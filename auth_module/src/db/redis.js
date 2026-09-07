// src/db/redis.js
import Redis from 'ioredis';
import { config } from '../config/index.js';

export const redis = new Redis(config.redis.url, {
  password: config.redis.password,
  lazyConnect: true,
  enableOfflineQueue: false,
  retryStrategy: (times) => (process.env.NODE_ENV === 'test' ? null : Math.min(times * 100, 3000)),
  enableReadyCheck: false,
});

redis.on('error', (err) => {
  if (!global.__mockRedis) {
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
  if (global.__mockRedis) return global.__mockRedis.rset(key, value, ttlSeconds);
  if (ttlSeconds) return redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  return redis.set(key, JSON.stringify(value));
}

export async function rget(key) {
  if (global.__mockRedis) return global.__mockRedis.rget(key);
  const raw = await redis.get(key);
  return raw ? JSON.parse(raw) : null;
}

export async function rdel(...keys) {
  if (global.__mockRedis) return global.__mockRedis.rdel(...keys);
  if (!keys.length) return 0;
  return redis.del(...keys);
}

export async function rincr(key, ttlSeconds) {
  if (global.__mockRedis) return global.__mockRedis.rincr(key, ttlSeconds);
  const count = await redis.incr(key);
  if (count === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
  return count;
}
