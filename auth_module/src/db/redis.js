// src/db/redis.js
import Redis from 'ioredis';
import { config } from '../config/index.js';

const mockStore = new Map();

export const redis = new Redis(config.redis.url, {
  password: config.redis.password,
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: 500,
  retryStrategy: (times) => (process.env.NODE_ENV === 'test' ? null : Math.min(times * 100, 1000)),
  enableReadyCheck: false,
});

redis.on('error', (err) => {
  if (process.env.NODE_ENV !== 'test') {
    console.error('[Redis] error', err.message);
  }
});

export const RedisKeys = {
  otpAttempts: (userId, purpose) => `otp:attempts:${userId}:${purpose}`,
  otpValue: (userId, purpose) => `otp:value:${userId}:${purpose}`,
  loginFails: (userId) => `auth:fails:${userId}`,
  jwtBlacklist: (jti) => `jwt:bl:${jti}`,
  refreshToken: (tokenHash) => `rt:${tokenHash}`,
  mfaPending: (challengeId) => `mfa:pending:${challengeId}`,
  trustedDevice: (userId, devId) => `dev:trusted:${userId}:${devId}`,
};

export async function rset(key, value, ttlSeconds) {
  if (redis.status === 'ready') {
    try {
      const val = JSON.stringify(value);
      if (ttlSeconds) return await redis.set(key, val, 'EX', ttlSeconds);
      return await redis.set(key, val);
    } catch {}
  }
  mockStore.set(key, JSON.stringify(value));
  return 'OK';
}

export async function rget(key) {
  if (redis.status === 'ready') {
    try {
      const raw = await redis.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch {}
  }
  const raw = mockStore.get(key);
  return raw ? JSON.parse(raw) : null;
}

export async function rdel(...keys) {
  if (redis.status === 'ready') {
    try {
      return await redis.del(...keys);
    } catch {}
  }
  let count = 0;
  for (const k of keys) {
    if (mockStore.delete(k)) count++;
  }
  return count;
}

export async function rincr(key, ttlSeconds) {
  if (redis.status === 'ready') {
    try {
      const count = await redis.incr(key);
      if (count === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
      return count;
    } catch {}
  }
  const current = mockStore.has(key) ? parseInt(mockStore.get(key), 10) : 0;
  const next = current + 1;
  mockStore.set(key, String(next));
  return next;
}
