// src/services/auth.service.js
import { randomUUID }  from 'crypto';
import { config }      from '../config/index.js';
import { hashPassword, verifyPassword, sha256, randomToken }
                       from '../utils/crypto.js';
import { query, queryOne, withTransaction } from '../db/pool.js';
import { RedisKeys, rset, rget, rdel, rincr } from '../db/redis.js';
import {
  signAccessToken, createRefreshToken,
  blacklistJwt, cacheRefreshToken, evictRefreshToken,
} from './jwt.service.js';
import { createMfaChallenge } from './mfa.service.js';

// ── Register ─────────────────────────────────────────────────────────────────

export async function register(dto) {
  const existing = await queryOne(
    `SELECT id FROM users WHERE email = ?`, [dto.email]
  );
  if (existing) throw Object.assign(new Error('Email already registered'), { statusCode: 409 });

  const passwordHash = await hashPassword(dto.password);

  const [result] = await query(
    `INSERT INTO users (uuid, email, password_hash, full_name, phone)
     VALUES (UUID(), ?, ?, ?, ?)`,
    [dto.email, passwordHash, dto.full_name ?? null, dto.phone ?? null]
  );

  await audit(result.insertId, 'user_registered', {});
  return { userId: result.insertId };
}

// ── Login (step 1 of 1 or 2) ──────────────────────────────────────────────

export async function login(fastify, dto) {
  const user = await queryOne(
    `SELECT id, uuid, email, password_hash, is_active, is_locked,
            locked_until, failed_login_count, mfa_enabled
     FROM users WHERE email = ? AND deleted_at IS NULL`,
    [dto.email]
  );

  if (!user || !(await verifyPassword(user.password_hash, dto.password))) {
    if (user) await recordFailedLogin(user.id, dto.ip ?? null);
    throw Object.assign(new Error('Invalid email or password'), { statusCode: 401 });
  }

  if (!user.is_active) {
    throw Object.assign(new Error('Account disabled'), { statusCode: 403 });
  }

  if (user.is_locked) {
    const until = new Date(user.locked_until);
    if (until > new Date()) {
      throw Object.assign(
        new Error(`Account locked until ${until.toISOString()}`),
        { statusCode: 423 }
      );
    }
    // Lock expired — clear it
    await query(`UPDATE users SET is_locked = 0, locked_until = NULL,
                 failed_login_count = 0 WHERE id = ?`, [user.id]);
  }

  // Reset failure counter on successful credential check
  await query(
    `UPDATE users SET failed_login_count = 0, last_login_at = NOW() WHERE id = ?`,
    [user.id]
  );
  await rdel(RedisKeys.loginFails(user.id));

  // Register / update device record
  if (dto.device_id) await upsertDevice(user.id, dto);

  // ── MFA required? ─────────────────────────────────────────────────────────
  if (user.mfa_enabled) {
    const challengeId = await createMfaChallenge(user.id);
    await audit(user.id, 'login_mfa_required', { challengeId });
    return { mfa_required: true, challenge_id: challengeId };
  }

  // ── Issue tokens directly ─────────────────────────────────────────────────
  return issueTokenPair(fastify, user, { mfa_verified: false, deviceId: dto.device_id });
}

// ── MFA verification (step 2) ─────────────────────────────────────────────

export async function completeMfaLogin(fastify, userId, mfaMethodId) {
  const user = await queryOne(
    `SELECT id, uuid, email FROM users WHERE id = ?`, [userId]
  );
  return issueTokenPair(fastify, user, { mfa_verified: true, mfaMethodId });
}

// ── Profile ───────────────────────────────────────────────────────────────

export async function getUserProfile(userId) {
  const user = await queryOne(
    `SELECT id, uuid, email, full_name, phone, is_active, is_email_verified,
            mfa_enabled, created_at, updated_at
     FROM users WHERE id = ? AND deleted_at IS NULL`,
    [userId]
  );
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });
  return user;
}

// ── Refresh ───────────────────────────────────────────────────────────────

export async function refreshTokens(fastify, rawToken) {
  const hash = sha256(rawToken);

  // Fall back to DB
  const session = await queryOne(
    `SELECT s.id, s.user_id, s.expires_at, s.mfa_verified, s.mfa_method_id,
            u.uuid, u.email
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.refresh_token_hash = ? AND s.is_active = 1`,
    [hash]
  );

  if (!session || new Date(session.expires_at) < new Date()) {
    await rdel(RedisKeys.refreshToken(hash));
    throw Object.assign(new Error('Refresh token invalid or expired'), { statusCode: 401 });
  }

  // Rotate: revoke old, issue new pair
  await query(`UPDATE sessions SET is_active = 0 WHERE id = ?`, [session.id]);
  await evictRefreshToken(hash);

  return issueTokenPair(fastify, session, {
    mfa_verified: session.mfa_verified,
    mfaMethodId:  session.mfa_method_id,
  });
}

// ── Logout ────────────────────────────────────────────────────────────────

export async function logout(jti, refreshToken, userId) {
  const hash = sha256(refreshToken ?? '');

  await Promise.all([
    blacklistJwt(jti, 60 * 60),  // blacklist access token for 1h
    evictRefreshToken(hash),
    query(`UPDATE sessions SET is_active = 0
           WHERE refresh_token_hash = ? AND user_id = ?`, [hash, userId]),
  ]);

  await audit(userId, 'session_revoked', { jti });
}

// ── Password management ───────────────────────────────────────────────────

export async function changePassword(userId, currentPassword, newPassword) {
  const user = await queryOne(
    `SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL`,
    [userId]
  );
  if (!user || !(await verifyPassword(user.password_hash, currentPassword))) {
    throw Object.assign(new Error('Current password incorrect'), { statusCode: 400 });
  }

  const newHash = await hashPassword(newPassword);
  await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, userId]);
  await audit(userId, 'password_changed', {});
  return { success: true };
}

export async function requestPasswordReset(email) {
  const user = await queryOne(
    `SELECT id FROM users WHERE email = ? AND deleted_at IS NULL`, [email]
  );
  // Always return success (no user enumeration)
  if (!user) return;

  const raw  = randomToken(32);
  const hash = sha256(raw);

  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
    [user.id, hash]
  );

  return raw;  // for dev/testing; in prod, send via email only
}

export async function resetPassword(rawToken, newPassword) {
  const hash = sha256(rawToken);
  const row  = await queryOne(
    `SELECT user_id FROM password_reset_tokens
     WHERE token_hash = ? AND is_used = 0 AND expires_at > NOW()`,
    [hash]
  );
  if (!row) throw Object.assign(new Error('Invalid or expired reset token'), { statusCode: 422 });

  const newHash = await hashPassword(newPassword);
  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE users SET password_hash = ? WHERE id = ?`,
      [newHash, row.user_id]
    );
    await conn.execute(
      `UPDATE password_reset_tokens SET is_used = 1 WHERE token_hash = ?`,
      [hash]
    );
    // Revoke all sessions on password change
    await conn.execute(
      `UPDATE sessions SET is_active = 0 WHERE user_id = ?`,
      [row.user_id]
    );
  });

  await audit(row.user_id, 'password_reset', {});
  return { success: true };
}

// ── Internal helpers ──────────────────────────────────────────────────────

async function issueTokenPair(fastify, user, { mfa_verified, mfaMethodId, deviceId } = {}) {
  const accessToken  = signAccessToken(fastify, {
    sub:         String(user.id ?? user.user_id),
    uuid:        user.uuid,
    email:       user.email,
    mfa_verified: !!mfa_verified,
  });

  const { token: refreshToken, hash } = createRefreshToken();
  const refreshTtl = 30 * 24 * 60 * 60;  // 30 days in seconds

  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO sessions
         (user_id, device_id, refresh_token_hash, mfa_verified, mfa_method_id, expires_at)
       VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))`,
      [
        user.id ?? user.user_id,
        deviceId  ?? null,
        hash,
        mfa_verified ? 1 : 0,
        mfaMethodId ?? null,
      ]
    );
  });

  await cacheRefreshToken(hash, user.id ?? user.user_id, refreshTtl);

  return { access_token: accessToken, refresh_token: refreshToken };
}

async function recordFailedLogin(userId, ip) {
  const key   = RedisKeys.loginFails(userId);
  const count = await rincr(key, config.lockout.lockMinutes * 60);

  await query(
    `UPDATE users SET failed_login_count = failed_login_count + 1 WHERE id = ?`,
    [userId]
  );

  if (count >= config.lockout.maxFailures) {
    await query(
      `UPDATE users SET is_locked = 1,
         locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
       WHERE id = ?`,
      [config.lockout.lockMinutes, userId]
    );
    await audit(userId, 'account_locked', { ip, reason: 'too_many_failures' });
  } else {
    await audit(userId, 'login_failed', { ip, attempt: count });
  }
}

async function upsertDevice(userId, dto) {
  await query(
    `INSERT INTO user_devices
       (user_id, device_id, device_name, model, os_version, app_version, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
       device_name  = COALESCE(VALUES(device_name), device_name),
       os_version   = COALESCE(VALUES(os_version),  os_version),
       app_version  = COALESCE(VALUES(app_version), app_version),
       last_seen_at = NOW()`,
    [
      userId,
      dto.device_id,
      dto.device_name ?? null,
      dto.model       ?? null,
      dto.os_version  ?? null,
      dto.app_version ?? null,
    ]
  );
}

async function audit(userId, eventType, metadata) {
  await query(
    `INSERT INTO auth_audit_log (user_id, event_type, metadata)
     VALUES (?, ?, ?)`,
    [userId, eventType, JSON.stringify(metadata)]
  ).catch(() => {});  // audit failure must never break the main flow
}
