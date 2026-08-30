// src/server.js
import 'dotenv/config';
import Fastify          from 'fastify';
import cors             from '@fastify/cors';
import helmet           from '@fastify/helmet';
import jwtPlugin        from '@fastify/jwt';
import rateLimit        from '@fastify/rate-limit';
import fastifySwagger   from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';

import { config }       from './config/index.js';
import { pool }         from './db/pool.js';
import { redis }        from './db/redis.js';

import { authRoutes }   from './routes/auth.routes.js';
import { mfaRoutes }    from './routes/mfa.routes.js';
import { deviceRoutes } from './routes/device.routes.js';

// ── Build app ──────────────────────────────────────────────────────────────

export async function buildApp(opts = {}) {
  const fastify = Fastify({
    logger: opts.logger ?? {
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

  if (opts.skipRateLimit !== true) {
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
  }

  // ── Swagger / OpenAPI documentation ───────────────────────────────────────

  await fastify.register(fastifySwagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Upvaas App Auth API',
        description: 'iOS Auth API with full MFA support, device management, and password reset endpoints.',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });

  await fastify.register(fastifySwaggerUi, {
    routePrefix: '/documentation',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
  });

  // Expose OpenAPI spec JSON directly
  fastify.get('/openapi.json', async () => {
    return fastify.swagger();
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

  // ── Health Route ───────────────────────────────────────────────────────────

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

  // ── Routes ─────────────────────────────────────────────────────────────────

  await fastify.register(authRoutes,   { prefix: '/auth' });
  await fastify.register(mfaRoutes,    { prefix: '/mfa'  });
  await fastify.register(deviceRoutes, { prefix: '/devices' });

  return fastify;
}

// ── Boot server if main module ──────────────────────────────────────────────

if (import.meta.url === `file://${process.argv[1]}`) {
  async function start() {
    try {
      await redis.connect();
      const app = await buildApp();
      await app.listen({ port: config.port, host: '0.0.0.0' });
      app.log.info(`Server listening on :${config.port}`);
    } catch (err) {
      console.error(err);
      process.exit(1);
    }
  }

  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, async () => {
      await redis.quit();
      await pool.end();
      process.exit(0);
    });
  }

  start();
}
