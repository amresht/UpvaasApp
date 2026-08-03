import { randomUUID, createHash, randomBytes } from 'crypto';
import { redis, RedisKeys } from './redis.js';

export function signAccessToken(fastify, payload) {
  const jti = randomUUID();
  return fastify.jwt.sign({ ...payload, jti });
}

export function createRefreshToken() {
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  return { token, hash };
}

export async function blacklistJwt(jti, ttlSeconds) {
  const key = RedisKeys.jwtBlacklist(jti);
  return redis.set(key, '1', 'EX', ttlSeconds);
}

export async function cacheRefreshToken(hash, userId, ttlSeconds) {
  const key = RedisKeys.refreshToken(hash);
  return redis.set(key, JSON.stringify({ userId }), 'EX', ttlSeconds);
}

export async function evictRefreshToken(hash) {
  const key = RedisKeys.refreshToken(hash);
  return redis.del(key);
}
