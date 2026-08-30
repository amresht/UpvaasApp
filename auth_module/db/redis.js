// src/db/redis.js
import Redis from 'ioredis';
import { config } from '../config/index.js';

export const redis = new Redis(config.redis.url, {
  password:        config.redis.password,
  lazyConnect:     true,
  retryStrategy:   (times) => Math.min(times * 100, 3000),
  enableReadyCheck: true,
});

redis.on('error', (err) => console.error('[Redis] error', err.message));

// ── Key helpers ────────────────────────────────────────────────────────────

export const RedisKeys = {
  // OTP rate limiting: track attempts per user+purpose
  otpAttempts:    (userId, purpose) => `otp:attempts:${userId}:${purpose}`,
  // OTP value: short-lived hash for SMS/email codes
  otpValue:       (userId, purpose) => `otp:value:${userId}:${purpose}`,
  // Failed login counter (before DB lock kicks in)
  loginFails:     (userId)          => `auth:fails:${userId}`,
  // JWT blacklist entry for a specific jti
  jwtBlacklist:   (jti)             => `jwt:bl:${jti}`,
  // Active refresh token reference
  refreshToken:   (tokenHash)       => `rt:${tokenHash}`,
  // MFA pending session (user passed password, awaiting MFA)
  mfaPending:     (challengeId)     => `mfa:pending:${challengeId}`,
  // Device trust cache
  trustedDevice:  (userId, devId)   => `dev:trusted:${userId}:${devId}`,
};

/** Store a value with optional TTL in seconds */
export async function rset(key, value, ttlSeconds) {
  if (ttlSeconds) return redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  return redis.set(key, JSON.stringify(value));
}

/** Get and JSON-parse a value */
export async function rget(key) {
  const raw = await redis.get(key);
  return raw ? JSON.parse(raw) : null;
}

/** Delete one or more keys */
export async function rdel(...keys) {
  if (!keys || keys.length === 0) return 0;
  return redis.del(...keys);
}

/** Atomic increment with optional expiry (sets expiry only on first call) */
export async function rincr(key, ttlSeconds) {
  const count = await redis.incr(key);
  if (count === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
  return count;
}
