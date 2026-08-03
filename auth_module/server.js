// src/server.js
import 'dotenv/config';
import Fastify          from 'fastify';
import cors             from '@fastify/cors';
import helmet           from '@fastify/helmet';
import jwtPlugin        from '@fastify/jwt';
import rateLimit        from '@fastify/rate-limit';

import { config }       from './config.js';
import { pool, initDb } from './pool.js';
import { redis, initRedis } from './redis.js';

import { authRoutes }   from './auth.routes.js';
import { mfaRoutes }    from './mfa.routes.js';
import { deviceRoutes } from './device.routes.js';

// ── Build app ──────────────────────────────────────────────────────────────

const fastify = Fastify({
  logger: {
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

// Authenticate decorator
fastify.decorate('authenticate', async (request, reply) => {
  try {
    await request.jwtVerify();
    const jti = request.user?.jti;
    if (jti) {
      const blacklisted = await redis.get(`jwt:bl:${jti}`);
      if (blacklisted) {
        return reply.status(401).send({ error: 'Unauthorized', message: 'Token is blacklisted' });
      }
    }
  } catch (err) {
    return reply.status(401).send({ error: 'Unauthorized', message: err.message });
  }
});

// ── Rate limiting ──────────────────────────────────────────────────────────

await fastify.register(rateLimit, {
  global:     true,
  max:        100,
  timeWindow: '1 minute',
  redis:      redis.isMock ? undefined : redis,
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

// ── Boot ───────────────────────────────────────────────────────────────────

async function start() {
  try {
    // Connect Redis
    await initRedis();
    await redis.connect();
    fastify.log.info('Redis connected');

    // Verify DB pool
    await initDb();
    await pool.execute('SELECT 1');
    fastify.log.info('MariaDB connected');

    await fastify.listen({ port: config.port, host: '0.0.0.0' });
    fastify.log.info(`Server listening on :${config.port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

// Graceful shutdown
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    fastify.log.info(`${sig} received — shutting down`);
    await fastify.close();
    await redis.quit();
    await pool.end();
    process.exit(0);
  });
}

start();
