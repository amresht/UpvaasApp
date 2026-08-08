// src/services/mfa.service.js
import { authenticator } from 'otplib';
import qrcode            from 'qrcode';
import { randomUUID }    from 'crypto';
import { config }        from '../config/index.js';
import { encrypt, decrypt, randomOtp, sha256, hashPassword, verifyPassword }
                         from '../utils/crypto.js';
import { query, queryOne, withTransaction } from '../db/pool.js';
import { RedisKeys, rset, rget, rdel, rincr } from '../db/redis.js';

authenticator.options = { issuer: config.totp.issuer };

// ── TOTP ────────────────────────────────────────────────────────────────────

export function generateTotpSecret() {
  return authenticator.generateSecret(32);
}

export async function buildTotpQrUrl(email, secret) {
  const otpauthUrl = authenticator.keyuri(email, config.totp.issuer, secret);
  return qrcode.toDataURL(otpauthUrl);  // base64 PNG → send to iOS app
}

export function verifyTotp(secret, token) {
  try {
    return authenticator.verify({ token, secret });
  } catch {
    return false;
  }
}

/**
 * Enroll TOTP for a user:
 *  1. Store encrypted secret (unverified)
 *  2. Return QR data URL for the app to display
 */
export async function enrollTotp(userId, email, friendlyName) {
  const secret    = generateTotpSecret();
  const encrypted = encrypt(secret);
  const qrDataUrl = await buildTotpQrUrl(email, secret);

  // Upsert: one TOTP method per user
  await query(
    `INSERT INTO mfa_methods
       (user_id, method_type, totp_secret, is_primary, is_verified, friendly_name)
     VALUES (?, 'totp', ?, 0, 0, ?)
     ON DUPLICATE KEY UPDATE
       totp_secret = VALUES(totp_secret),
       is_verified = 0,
       updated_at  = NOW()`,
    [userId, encrypted, friendlyName ?? 'Authenticator App']
  );

  return { secret, qrDataUrl };  // secret shown once for manual entry
}

/**
 * Verify the first TOTP token after enrollment → mark method verified.
 */
export async function confirmTotpEnrollment(userId, token) {
  const method = await queryOne(
    `SELECT id, totp_secret FROM mfa_methods
     WHERE user_id = ? AND method_type = 'totp'`,
    [userId]
  );
  if (!method) throw Object.assign(new Error('TOTP not enrolled'), { statusCode: 400 });

  const secret = decrypt(method.totp_secret);
  if (!verifyTotp(secret, token)) {
    throw Object.assign(new Error('Invalid TOTP token'), { statusCode: 422 });
  }

  await query(
    `UPDATE mfa_methods SET is_verified = 1, last_used_at = NOW()
     WHERE id = ?`, [method.id]
  );
  await query(`UPDATE users SET mfa_enabled = 1 WHERE id = ?`, [userId]);
  return true;
}

// ── OTP (SMS / Email) ───────────────────────────────────────────────────────

/**
 * Generate and store a time-limited OTP in Redis.
 * The caller is responsible for sending it via SMS/email.
 */
export async function generateOtp(userId, purpose) {
  const attemptsKey = RedisKeys.otpAttempts(userId, purpose);
  const attempts    = await rincr(attemptsKey, config.otp.expiresMinutes * 60);

  if (attempts > config.otp.maxAttempts) {
    throw Object.assign(
      new Error('Too many OTP requests. Please wait before retrying.'),
      { statusCode: 429 }
    );
  }

  const code    = randomOtp(6);
  const hash    = await hashPassword(code);
  const ttlSecs = config.otp.expiresMinutes * 60;

  await rset(RedisKeys.otpValue(userId, purpose), hash, ttlSecs);

  // Persist to DB for audit (no plain code stored)
  await query(
    `INSERT INTO otp_challenges
       (user_id, otp_hash, purpose, destination, expires_at)
     VALUES (?, ?, ?, 'redis', DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [userId, hash, purpose, ttlSecs]
  );

  return code;  // caller sends this to user
}

export async function verifyOtp(userId, purpose, code) {
  const hash = await rget(RedisKeys.otpValue(userId, purpose));
  if (!hash) throw Object.assign(new Error('OTP expired or not found'), { statusCode: 422 });

  const valid = await verifyPassword(hash, code);
  if (!valid)  throw Object.assign(new Error('Invalid OTP'),             { statusCode: 422 });

  await rdel(
    RedisKeys.otpValue(userId, purpose),
    RedisKeys.otpAttempts(userId, purpose)
  );
  return true;
}

// ── Backup Codes ────────────────────────────────────────────────────────────

export async function generateBackupCodes(userId, count = 10) {
  const codes = Array.from({ length: count }, () =>
    randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
  );

  await withTransaction(async (conn) => {
    await conn.execute(`DELETE FROM mfa_backup_codes WHERE user_id = ?`, [userId]);
    for (const code of codes) {
      const hash = await hashPassword(code);
      const lookupHash = sha256(code);
      await conn.execute(
        `INSERT INTO mfa_backup_codes (user_id, code_hash, lookup_hash) VALUES (?, ?, ?)`,
        [userId, hash, lookupHash]
      );
    }
  });

  return codes;  // shown once — user must save them
}

export async function verifyBackupCode(userId, rawCode) {
  const attemptsKey = RedisKeys.backupAttempts(userId);
  const maxAttempts = config.lockout?.maxFailures ?? 5;
  const lockSeconds = (config.lockout?.lockMinutes ?? 30) * 60;

  // 1. Rate Limiting check before database query or slow hash validation
  const attempts = await rget(attemptsKey) || 0;
  if (attempts >= maxAttempts) {
    throw Object.assign(
      new Error('Too many failed backup code attempts. Please wait before retrying.'),
      { statusCode: 429 }
    );
  }

  const lookupHash = sha256(rawCode);

  // 2. Fast Indexed Lookup (New Format)
  const [stored] = await query(
    `SELECT id, code_hash FROM mfa_backup_codes
     WHERE user_id = ? AND used_at IS NULL AND lookup_hash = ?`,
    [userId, lookupHash]
  );

  if (stored && stored.length > 0) {
    const row = stored[0];
    const isValid = await verifyPassword(row.code_hash, rawCode);
    if (isValid) {
      // Success: clear rate limit and mark code as used
      await rdel(attemptsKey);
      await query(
        `UPDATE mfa_backup_codes SET used_at = NOW() WHERE id = ?`,
        [row.id]
      );
      return true;
    } else {
      // Failure (collision or database corruption)
      await rincr(attemptsKey, lockSeconds);
      throw Object.assign(new Error('Invalid or already-used backup code'), { statusCode: 422 });
    }
  }

  // 3. Fallback for Legacy Format
  // Query to see if user has any legacy (unindexed) codes remaining
  const [legacyCodes] = await query(
    `SELECT id, code_hash FROM mfa_backup_codes
     WHERE user_id = ? AND used_at IS NULL AND lookup_hash IS NULL`,
    [userId]
  );

  if (!legacyCodes || legacyCodes.length === 0) {
    // No legacy codes exist, and no indexed match was found -> immediate rejection
    await rincr(attemptsKey, lockSeconds);
    throw Object.assign(new Error('Invalid or already-used backup code'), { statusCode: 422 });
  }

  // Legacy codes do exist -> sequential check (slow verification)
  for (const row of legacyCodes) {
    const isValid = await verifyPassword(row.code_hash, rawCode);
    if (isValid) {
      // Success: clear rate limit, mark this legacy code as used
      await rdel(attemptsKey);
      await query(
        `UPDATE mfa_backup_codes SET used_at = NOW() WHERE id = ?`,
        [row.id]
      );

      // Secure future logins by transparently invalidating remaining legacy codes
      await query(
        `DELETE FROM mfa_backup_codes WHERE user_id = ? AND lookup_hash IS NULL AND used_at IS NULL`,
        [userId]
      );

      return true;
    }
  }

  // None of the legacy codes matched
  await rincr(attemptsKey, lockSeconds);
  throw Object.assign(new Error('Invalid or already-used backup code'), { statusCode: 422 });
}

// ── MFA Challenge (pending session) ─────────────────────────────────────────

export async function createMfaChallenge(userId) {
  const challengeId = randomUUID();
  await rset(
    RedisKeys.mfaPending(challengeId),
    { userId },
    300  // 5-minute window to complete MFA
  );
  return challengeId;
}

export async function resolveMfaChallenge(challengeId) {
  const data = await rget(RedisKeys.mfaPending(challengeId));
  if (!data) throw Object.assign(new Error('MFA challenge expired'), { statusCode: 422 });
  await rdel(RedisKeys.mfaPending(challengeId));
  return data;  // { userId }
}

// ── Verify any MFA method ────────────────────────────────────────────────────

export async function verifyMfaCode(userId, methodType, code) {
  switch (methodType) {
    case 'totp': {
      const m = await queryOne(
        `SELECT totp_secret FROM mfa_methods
         WHERE user_id = ? AND method_type = 'totp' AND is_verified = 1`,
        [userId]
      );
      if (!m) throw Object.assign(new Error('TOTP not enrolled'), { statusCode: 400 });
      const ok = verifyTotp(decrypt(m.totp_secret), code);
      if (!ok) throw Object.assign(new Error('Invalid TOTP'), { statusCode: 422 });
      return true;
    }
    case 'sms':
    case 'email':
      return verifyOtp(userId, 'login_mfa', code);

    case 'backup_code':
      return verifyBackupCode(userId, code);

    default:
      throw Object.assign(new Error('Unsupported MFA method'), { statusCode: 400 });
  }
}
