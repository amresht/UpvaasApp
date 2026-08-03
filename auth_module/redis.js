import Redis from 'ioredis';
import { config } from './config.js';

class MockRedis {
  constructor() {
    this.store = new Map();
    this.ttls = new Map();
  }
  async connect() {
    return true;
  }
  async ping() {
    return 'PONG';
  }
  async quit() {
    return true;
  }
  async disconnect() {
    return true;
  }
  on(event, handler) {
    return this;
  }
  async get(key) {
    if (this.ttls.has(key) && this.ttls.get(key) < Date.now()) {
      this.store.delete(key);
      this.ttls.delete(key);
      return null;
    }
    const val = this.store.get(key);
    return val !== undefined ? val : null;
  }
  async set(key, value, mode, duration) {
    this.store.set(key, String(value));
    if (mode === 'EX' && duration) {
      this.ttls.set(key, Date.now() + duration * 1000);
    } else {
      this.ttls.delete(key);
    }
    return 'OK';
  }
  async del(...keys) {
    let deleted = 0;
    for (const key of keys) {
      if (this.store.delete(key)) deleted++;
      this.ttls.delete(key);
    }
    return deleted;
  }
  async incr(key) {
    const val = await this.get(key);
    const num = (parseInt(val, 10) || 0) + 1;
    await this.set(key, String(num));
    return num;
  }
  async expire(key, seconds) {
    this.ttls.set(key, Date.now() + seconds * 1000);
    return 1;
  }
}

// Try using real Redis, fallback to MockRedis if offline/unavailable
let realRedis;
try {
  realRedis = new Redis(config.redis.url, {
    password:        config.redis.password,
    lazyConnect:     true,
    retryStrategy:   () => null, // don't reconnect infinitely in mock scenarios
    enableReadyCheck: true,
    connectTimeout:  1000,
  });
  realRedis.on('error', () => {}); // swallow
} catch (e) {
  realRedis = null;
}

const mockRedis = new MockRedis();
let useReal = false;

// Attempt connection helper
export async function initRedis() {
  if (!realRedis) {
    useReal = false;
    return;
  }
  try {
    await realRedis.connect();
    useReal = true;
    console.log('[Redis] Connected to real Redis server');
  } catch (err) {
    useReal = false;
    console.warn('[Redis] Connection failed, falling back to in-memory cache');
  }
}

export const redis = new Proxy({}, {
  get(target, prop) {
    if (prop === 'isMock') return !useReal;
    const active = useReal ? realRedis : mockRedis;
    return typeof active[prop] === 'function' ? active[prop].bind(active) : active[prop];
  }
});

// ── Key helpers ────────────────────────────────────────────────────────────

export const RedisKeys = {
  otpAttempts:    (userId, purpose) => `otp:attempts:${userId}:${purpose}`,
  otpValue:       (userId, purpose) => `otp:value:${userId}:${purpose}`,
  loginFails:     (userId)          => `auth:fails:${userId}`,
  jwtBlacklist:   (jti)             => `jwt:bl:${jti}`,
  refreshToken:   (tokenHash)       => `rt:${tokenHash}`,
  mfaPending:     (challengeId)     => `mfa:pending:${challengeId}`,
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
