// src/server.js
import 'dotenv/config';
import Fastify          from 'fastify';
import cors             from '@fastify/cors';
import helmet           from '@fastify/helmet';
import jwtPlugin        from '@fastify/jwt';
import rateLimit        from '@fastify/rate-limit';

import { config }       from './config/index.js';
import { pool }         from './db/pool.js';
import { redis }        from './db/redis.js';

import { authRoutes }   from './routes/auth.routes.js';
import { mfaRoutes }    from './routes/mfa.routes.js';
import { deviceRoutes } from './routes/device.routes.js';

export async function buildApp() {
  const isTest = process.env.NODE_ENV === 'test';

  const fastify = Fastify({
    logger: isTest
      ? false
      : {
          level: config.isDev ? 'debug' : 'info',
          transport: config.isDev
            ? { target: 'pino-pretty', options: { colorize: true } }
            : undefined,
        },
    trustProxy: true,
  });

  // ── Security plugins ───────────────────────────────────────────────────────
  await fastify.register(helmet, { global: true });

  await fastify.register(cors, {
    origin:      config.isDev ? '*' : ['https://yourdomain.com'],
    credentials: true,
  });

  await fastify.register(jwtPlugin, {
    secret: config.jwt.accessSecret,
  });

  // ── Rate limiting ──────────────────────────────────────────────────────────
  await fastify.register(rateLimit, {
    global:     true,
    max:        100,
    timeWindow: '1 minute',
    redis:      redis,
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: () => ({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please slow down.',
      retryAfter: 60,
    }),
  });

  // ── Global error handler ───────────────────────────────────────────────────
  fastify.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;

    if (status === 500 && !config.isDev) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Internal server error' });
    }

    return reply.status(status).send({
      error:   error.message,
      ...(error.details && { details: error.details }),
    });
  });

  // ── Routes ─────────────────────────────────────────────────────────────────
  fastify.get('/health', async () => {
    const [dbOk] = await pool.execute('SELECT 1').then(() => [true]).catch(() => [false]);
    const redisOk = await redis.ping().then(() => true).catch(() => false);
    return {
      status:    dbOk && redisOk ? 'ok' : 'degraded',
      mariadb:   dbOk    ? 'ok' : 'error',
      redis:     redisOk ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
    };
  });

  await fastify.register(authRoutes,   { prefix: '/auth' });
  await fastify.register(mfaRoutes,    { prefix: '/mfa'  });
  await fastify.register(deviceRoutes, { prefix: '/devices' });

  return fastify;
}

// ── Boot ───────────────────────────────────────────────────────────────────

export async function start() {
  try {
    const app = await buildApp();

    // Connect Redis
    await redis.connect();
    app.log.info('Redis connected');

    // Verify DB pool
    await pool.execute('SELECT 1');
    app.log.info('MariaDB connected');

    await app.listen({ port: config.port, host: '0.0.0.0' });
    app.log.info(`Server listening on :${config.port}`);

    for (const sig of ['SIGINT', 'SIGTERM']) {
      process.on(sig, async () => {
        app.log.info(`${sig} received — shutting down`);
        await app.close();
        await redis.quit();
        await pool.end();
        process.exit(0);
      });
    }
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  start();
}
