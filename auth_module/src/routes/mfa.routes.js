// src/routes/mfa.routes.js
import * as mfaService from '../services/mfa.service.js';
import * as authService from '../services/auth.service.js';
import * as schemas from '../schemas/mfa.schemas.js';

export async function mfaRoutes(fastify) {
  fastify.post('/verify', { schema: schemas.mfaVerifySchema }, async (req, reply) => {
    const challenge = await mfaService.resolveMfaChallenge(req.body.challenge_id);
    await mfaService.verifyMfaCode(challenge.userId, req.body.method_type, req.body.code);
    const tokens = await authService.completeMfaLogin(fastify, challenge.userId);
    return reply.status(200).send(tokens);
  });

  fastify.post('/totp/enroll', { schema: schemas.totpEnrollSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.enrollTotp(userId, req.user.email, req.body?.friendly_name);
    return reply.status(200).send(result);
  });

  fastify.post('/totp/confirm', { schema: schemas.totpConfirmSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.confirmTotpEnrollment(userId, req.body.token);
    return reply.status(200).send(result);
  });

  fastify.delete('/totp', { schema: schemas.totpDeleteSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.removeTotp(userId);
    return reply.status(200).send(result);
  });

  fastify.post('/otp/request', { schema: schemas.otpRequestSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.generateOtp(userId, req.body?.purpose || 'login_mfa');
    return reply.status(200).send(result);
  });

  fastify.post('/backup-codes/generate', { schema: schemas.backupCodesGenerateSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.generateBackupCodes(userId);
    return reply.status(200).send(result);
  });

  fastify.get('/status', { schema: schemas.mfaStatusSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await mfaService.getMfaStatus(userId);
    return reply.status(200).send(result);
  });
}
