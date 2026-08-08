import Redis from 'ioredis';
import { config } from '../config/index.js';

// In-memory mock Redis for fallback or local tests when no Redis is running
class MockRedis {
  constructor() {
    this.store = new Map();
    this.ttls = new Map();
  }

  async get(key) {
    if (this._isExpired(key)) {
      this.del(key);
      return null;
    }
    return this.store.get(key) || null;
  }

  async set(key, value, mode, duration) {
    this.store.set(key, value);
    if (mode === 'EX' && duration) {
      this.ttls.set(key, Date.now() + duration * 1000);
    } else {
      this.ttls.delete(key);
    }
    return 'OK';
  }

  async del(...keys) {
    let count = 0;
    for (const key of keys) {
      if (this.store.has(key)) {
        this.store.delete(key);
        this.ttls.delete(key);
        count++;
      }
    }
    return count;
  }

  async incr(key) {
    let val = parseInt(this.store.get(key) || '0', 10);
    val++;
    this.store.set(key, String(val));
    return val;
  }

  async expire(key, seconds) {
    if (this.store.has(key)) {
      this.ttls.set(key, Date.now() + seconds * 1000);
      return 1;
    }
    return 0;
  }

  async ping() {
    return 'PONG';
  }

  async connect() {
    return true;
  }

  async quit() {
    return true;
  }

  on(event, handler) {}

  _isExpired(key) {
    if (!this.ttls.has(key)) return false;
    return Date.now() > this.ttls.get(key);
  }
}

let realRedis;
try {
  realRedis = new Redis(config.redis.url, {
    password:        config.redis.password,
    lazyConnect:     true,
    retryStrategy:   (times) => Math.min(times * 100, 3000),
    enableReadyCheck: true,
  });
} catch (e) {
  realRedis = null;
}

const mockRedis = new MockRedis();
let useReal = false;

export const redis = new Proxy({}, {
  get(target, prop) {
    const active = useReal ? realRedis : mockRedis;
    return typeof active[prop] === 'function' ? active[prop].bind(active) : active[prop];
  }
});

// Attempt Redis connection helper
export async function initRedis() {
  if (!realRedis) {
    useReal = false;
    return;
  }
  try {
    await realRedis.connect();
    useReal = true;
    console.log('[Redis] Connected to real server');
  } catch (err) {
    useReal = false;
    console.warn('[Redis] Connection failed, falling back to in-memory store');
  }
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
  // Backup code rate limiting attempts per user
  backupAttempts: (userId)          => `mfa:backup_attempts:${userId}`,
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
