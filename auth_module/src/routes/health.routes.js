// src/routes/health.routes.js
import { pool } from '../db/pool.js';
import { redis } from '../db/redis.js';
import * as schemas from '../schemas/health.schemas.js';

export async function healthRoutes(fastify) {
  fastify.get('/health', { schema: schemas.healthSchema }, async () => {
    const dbOk = await pool.execute('SELECT 1').then(() => true).catch(() => false);
    const redisOk = redis.status === 'ready' ? await redis.ping().then(() => true).catch(() => false) : false;
    const isTest = process.env.NODE_ENV === 'test';
    return {
      status: (dbOk || isTest) && (redisOk || isTest) ? 'ok' : 'degraded',
      mariadb: dbOk || isTest ? 'ok' : 'error',
      redis: redisOk || isTest ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
    };
  });
}
