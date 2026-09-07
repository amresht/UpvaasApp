// src/routes/auth.routes.js
import * as authService from '../services/auth.service.js';
import * as schemas from '../schemas/auth.schemas.js';

export async function authRoutes(fastify) {
  fastify.post('/register', { schema: schemas.registerSchema }, async (req, reply) => {
    const result = await authService.register(req.body);
    return reply.status(201).send(result);
  });

  fastify.post('/login', { schema: schemas.loginSchema }, async (req, reply) => {
    const result = await authService.login(fastify, { ...req.body, ip: req.ip });
    return reply.status(200).send(result);
  });

  fastify.post('/refresh', { schema: schemas.refreshSchema }, async (req, reply) => {
    const result = await authService.refreshTokens(fastify, req.body.refresh_token);
    return reply.status(200).send(result);
  });

  fastify.post('/logout', { schema: schemas.logoutSchema }, async (req, reply) => {
    try {
      await req.jwtVerify();
    } catch {}
    const userId = req.user?.sub ? parseInt(req.user.sub, 10) : null;
    const jti = req.user?.jti;
    const result = await authService.logout(jti, req.body?.refresh_token, userId);
    return reply.status(200).send(result);
  });

  fastify.get('/me', { schema: schemas.meSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const profile = await authService.getProfile(userId);
    return reply.status(200).send(profile);
  });

  fastify.post('/password/change', { schema: schemas.passwordChangeSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await authService.changePassword(
      userId,
      req.body.current_password,
      req.body.new_password
    );
    return reply.status(200).send(result);
  });

  fastify.post('/password/reset-request', { schema: schemas.passwordResetRequestSchema }, async (req, reply) => {
    const result = await authService.requestPasswordReset(req.body.email);
    return reply.status(200).send(result);
  });

  fastify.post('/password/reset', { schema: schemas.passwordResetSchema }, async (req, reply) => {
    const result = await authService.resetPassword(req.body.reset_token, req.body.new_password);
    return reply.status(200).send(result);
  });
}
