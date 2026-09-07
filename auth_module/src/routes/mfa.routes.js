// src/routes/mfa.routes.js
import * as mfaService from '../services/mfa.service.js';

export async function mfaRoutes(fastify) {
  fastify.post('/verify', async (req, reply) => {
    const { challenge_id, code, method_type } = req.body || {};
    const pending = await mfaService.resolveMfaChallenge(challenge_id);
    await mfaService.verifyMfaCode(pending.userId, method_type, code);
    return reply.send({ success: true, userId: pending.userId });
  });

  fastify.post('/totp/enroll', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    const email = req.user.email;
    const result = await mfaService.enrollTotp(userId, email, req.body?.friendly_name);
    return reply.send(result);
  });

  fastify.post('/totp/confirm', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    const { token } = req.body || {};
    await mfaService.confirmTotpEnrollment(userId, token);
    return reply.send({ success: true });
  });
}
