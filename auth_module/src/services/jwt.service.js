// src/services/jwt.service.js
import { randomUUID } from 'crypto';
import { sha256, randomToken } from '../utils/crypto.js';
import { RedisKeys, rset, rdel, rget } from '../db/redis.js';

export function signAccessToken(fastify, payload) {
  const jti = randomUUID();
  return fastify.jwt.sign(
    { ...payload, jti },
    { expiresIn: '15m' }
  );
}

export function createRefreshToken() {
  const token = randomToken(64);
  const hash = sha256(token);
  return { token, hash };
}

export async function blacklistJwt(jti, ttlSeconds = 3600) {
  if (!jti) return;
  await rset(RedisKeys.jwtBlacklist(jti), { revokedAt: new Date().toISOString() }, ttlSeconds);
}

export async function isJwtBlacklisted(jti) {
  if (!jti) return false;
  const val = await rget(RedisKeys.jwtBlacklist(jti));
  return val !== null;
}

export async function cacheRefreshToken(hash, userId, ttlSeconds) {
  await rset(RedisKeys.refreshToken(hash), { userId }, ttlSeconds);
}

export async function evictRefreshToken(hash) {
  if (!hash) return;
  await rdel(RedisKeys.refreshToken(hash));
}
