// src/services/jwt.service.js
import { sha256, randomToken } from '../utils/crypto.js';
import { RedisKeys, rset, rdel } from '../db/redis.js';

export function signAccessToken(fastify, payload) {
  if (fastify && fastify.jwt) {
    return fastify.jwt.sign(payload, { expiresIn: '15m' });
  }
  // Mock token for testing when fastify instance not provided
  return `mock_access_token_${payload.sub}_${Date.now()}`;
}

export function createRefreshToken() {
  const token = randomToken(64);
  const hash = sha256(token);
  return { token, hash };
}

export async function blacklistJwt(jti, ttlSeconds = 3600) {
  await rset(RedisKeys.jwtBlacklist(jti), { blacklisted: true }, ttlSeconds);
}

export async function cacheRefreshToken(tokenHash, userId, ttlSeconds = 30 * 24 * 3600) {
  await rset(RedisKeys.refreshToken(tokenHash), { userId }, ttlSeconds);
}

export async function evictRefreshToken(tokenHash) {
  await rdel(RedisKeys.refreshToken(tokenHash));
}
