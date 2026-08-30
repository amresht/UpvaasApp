import { randomToken, sha256 } from '../utils/crypto.js';
import { RedisKeys, rset, rdel } from '../db/redis.js';
import { config } from '../config/index.js';

export function signAccessToken(fastify, payload) {
  return fastify.jwt.sign(payload, { expiresIn: config.jwt.accessTtl });
}

export function createRefreshToken() {
  const token = randomToken(32);
  const hash = sha256(token);
  return { token, hash };
}

export async function blacklistJwt(jti, ttlSeconds = 3600) {
  if (!jti) return;
  await rset(RedisKeys.jwtBlacklist(jti), { blacklisted: true }, ttlSeconds);
}

export async function cacheRefreshToken(hash, userId, ttlSeconds = 30 * 24 * 60 * 60) {
  await rset(RedisKeys.refreshToken(hash), { userId }, ttlSeconds);
}

export async function evictRefreshToken(hash) {
  if (!hash) return;
  await rdel(RedisKeys.refreshToken(hash));
}
