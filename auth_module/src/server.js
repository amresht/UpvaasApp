// src/server.js
import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwtPlugin from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';

import { config } from './config/index.js';
import { pool } from './db/pool.js';
import { redis } from './db/redis.js';

import { authRoutes } from './routes/auth.routes.js';
import { mfaRoutes } from './routes/mfa.routes.js';
import { deviceRoutes } from './routes/device.routes.js';
import { maintenanceRoutes } from './routes/maintenance.routes.js';

export async function buildApp() {
  const fastify = Fastify({
    logger: config.isDev && process.env.NODE_ENV !== 'test',
    trustProxy: true,
  });

  await fastify.register(helmet, { global: true });

  await fastify.register(cors, {
    origin: config.isDev ? '*' : ['https://yourdomain.com'],
    credentials: true,
  });

  await fastify.register(jwtPlugin, {
    secret: config.jwt.accessSecret,
  });

  fastify.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized' });
    }
  });

  await fastify.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    ...(redis.status === 'ready' && { redis }),
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: () => ({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please slow down.',
      retryAfter: 60,
    }),
  });

  fastify.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;

    if (status === 500 && !config.isDev) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Internal server error' });
    }

    return reply.status(status).send({
      error: error.message,
      code: error.code,
      ...(error.details && { details: error.details }),
    });
  });

  fastify.get('/health', async () => {
    const dbOk = await pool.execute('SELECT 1').then(() => true).catch(() => false);
    const redisOk = await redis.ping().then(() => true).catch(() => false);
    return {
      status: dbOk && redisOk ? 'ok' : 'degraded',
      mariadb: dbOk ? 'ok' : 'error',
      redis: redisOk ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
    };
  });

  await fastify.register(authRoutes, { prefix: '/auth' });
  await fastify.register(mfaRoutes, { prefix: '/mfa' });
  await fastify.register(deviceRoutes, { prefix: '/devices' });
  await fastify.register(maintenanceRoutes, { prefix: '/maintenance' });

  return fastify;
}

export function buildServer() {
  return buildApp();
}

async function start() {
  try {
    const app = await buildApp();
    await redis.connect();
    app.log.info('Redis connected');

    await pool.execute('SELECT 1');
    app.log.info('MariaDB connected');

    await app.listen({ port: config.port, host: '0.0.0.0' });
    app.log.info(`Server listening on :${config.port}`);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  start();
}
