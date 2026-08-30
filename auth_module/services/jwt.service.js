import { randomUUID } from 'crypto';
import { randomToken, sha256 } from '../utils/crypto.js';
import { RedisKeys, rset, rdel, rget } from '../db/redis.js';

export function signAccessToken(fastify, payload) {
  const jti = randomUUID();
  return fastify.jwt.sign(
    { ...payload, jti },
    { expiresIn: '15m' }
  );
}

export function createRefreshToken() {
  const token = randomToken(32);
  const hash = sha256(token);
  return { token, hash };
}

export async function blacklistJwt(jti, ttlSeconds = 3600) {
  if (!jti) return;
  await rset(RedisKeys.jwtBlacklist(jti), true, ttlSeconds);
}

export async function isJwtBlacklisted(jti) {
  if (!jti) return false;
  const isBlocked = await rget(RedisKeys.jwtBlacklist(jti));
  return !!isBlocked;
}

export async function cacheRefreshToken(hash, userId, ttlSeconds) {
  await rset(RedisKeys.refreshToken(hash), { userId }, ttlSeconds);
}

export async function evictRefreshToken(hash) {
  if (!hash) return;
  await rdel(RedisKeys.refreshToken(hash));
}
