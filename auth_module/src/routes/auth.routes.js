// src/routes/auth.routes.js
import * as authService from '../services/auth.service.js';

export async function authRoutes(fastify) {
  fastify.post('/register', async (req, reply) => {
    const result = await authService.register(req.body);
    return reply.status(201).send(result);
  });

  fastify.post('/login', async (req, reply) => {
    const result = await authService.login(fastify, { ...req.body, ip: req.ip });
    return reply.send(result);
  });

  fastify.post('/refresh', async (req, reply) => {
    const { refresh_token } = req.body || {};
    const result = await authService.refreshTokens(fastify, refresh_token);
    return reply.send(result);
  });

  fastify.post('/logout', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const jti = req.user?.jti || 'default_jti';
    const userId = req.user?.sub;
    const { refresh_token } = req.body || {};
    await authService.logout(jti, refresh_token, userId);
    return reply.send({ success: true });
  });

  fastify.get('/me', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    return reply.send({ user: req.user });
  });

  fastify.post('/password/reset-request', async (req, reply) => {
    const { email } = req.body || {};
    const token = await authService.requestPasswordReset(email);
    return reply.send({ success: true, token });
  });

  fastify.post('/password/reset', async (req, reply) => {
    const { token, new_password } = req.body || {};
    await authService.resetPassword(token, new_password);
    return reply.send({ success: true });
  });
}
