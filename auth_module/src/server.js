// src/server.js
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwtPlugin from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';

import { config } from './config/index.js';
import { pool } from './db/pool.js';
import { redis } from './db/redis.js';

import { authRoutes } from './routes/auth.routes.js';
import { mfaRoutes } from './routes/mfa.routes.js';
import { deviceRoutes } from './routes/device.routes.js';
import { healthRoutes } from './routes/health.routes.js';

export async function buildServer(opts = {}) {
  const fastify = Fastify({
    logger: opts.logger ?? {
      level: config.isDev ? 'debug' : 'info',
      transport: config.isDev ? { target: 'pino-pretty', options: { colorize: true } } : undefined,
    },
    trustProxy: true,
  });

  // ── OpenAPI / Swagger ──────────────────────────────────────────────────────
  await fastify.register(fastifySwagger, {
    openapi: {
      openapi: '3.0.0',
      info: {
        title: 'Upvaas Auth API',
        description: 'Authentication and user management API specification',
        version: '1.0.0',
      },
      servers: [
        {
          url: 'http://localhost:3000',
          description: 'Development server',
        },
      ],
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
  });

  // Expose JSON OpenAPI endpoint
  fastify.get('/openapi.json', async () => {
    return fastify.swagger();
  });

  // ── Security plugins ───────────────────────────────────────────────────────
  await fastify.register(helmet, { global: true });
  await fastify.register(cors, {
    origin: config.isDev ? '*' : ['https://yourdomain.com'],
    credentials: true,
  });

  await fastify.register(jwtPlugin, {
    secret: config.jwt.accessSecret,
  });

  // ── Rate limiting ──────────────────────────────────────────────────────────
  await fastify.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    ...(redis.status === 'ready' ? { redis } : {}),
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

    if (error.validation) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: error.message,
        details: error.validation,
      });
    }

    if (status === 500 && !config.isDev) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Internal server error' });
    }

    return reply.status(status).send({
      error: error.message,
      ...(error.details && { details: error.details }),
    });
  });

  // ── Routes ─────────────────────────────────────────────────────────────────
  await fastify.register(healthRoutes);
  await fastify.register(authRoutes, { prefix: '/auth' });
  await fastify.register(mfaRoutes, { prefix: '/mfa' });
  await fastify.register(deviceRoutes, { prefix: '/devices' });

  return fastify;
}

export async function start() {
  const fastify = await buildServer();
  try {
    await redis.connect().catch(() => {});
    await pool.execute('SELECT 1').catch(() => {});

    await fastify.listen({ port: config.port, host: '0.0.0.0' });
    fastify.log.info(`Server listening on :${config.port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith('server.js') && !process.env.NODE_ENV?.includes('test')) {
  start();
}
