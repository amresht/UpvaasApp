// src/db/redis.js
import Redis from 'ioredis';
import { config } from '../config/index.js';

const isTest = process.env.NODE_ENV === 'test';

class MockRedis {
  constructor() {
    this.store = new Map();
    this.status = 'ready';
  }
  on() {}
  defineCommand(name) {
    this[name] = async (...args) => {
      const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
      const res = [0, 100, 60, 0];
      if (cb) cb(null, res);
      return res;
    };
  }
  async connect() { return 'OK'; }
  async quit() { return 'OK'; }
  async disconnect() { return 'OK'; }
  async ping() { return 'PONG'; }
  async get(key) { return this.store.get(key) ?? null; }
  async set(key, value) { this.store.set(key, value); return 'OK'; }
  async del(...keys) {
    let count = 0;
    for (const k of keys) {
      if (this.store.delete(k)) count++;
    }
    return count;
  }
  async incr(key) {
    const val = (parseInt(this.store.get(key) || '0', 10) + 1).toString();
    this.store.set(key, val);
    return parseInt(val, 10);
  }
  async expire() { return 1; }
}

export const redis = isTest
  ? new MockRedis()
  : new Redis(config.redis.url, {
      password:        config.redis.password,
      lazyConnect:     true,
      maxRetriesPerRequest: 1,
      retryStrategy:   (times) => (times > 3 ? null : Math.min(times * 100, 1000)),
      enableReadyCheck: true,
    });

if (!isTest) {
  redis.on('error', (err) => console.error('[Redis] error', err.message));
}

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
  return redis.del(...keys);
}

/** Atomic increment with optional expiry (sets expiry only on first call) */
export async function rincr(key, ttlSeconds) {
  const count = await redis.incr(key);
  if (count === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
  return count;
}
