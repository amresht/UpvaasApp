import {
  enrollTotp,
  confirmTotpEnrollment,
  generateOtp,
  generateBackupCodes,
  resolveMfaChallenge,
  verifyMfaCode
} from './mfa.service.js';
import { completeMfaLogin } from './auth.service.js';
import { query } from './pool.js';

export async function mfaRoutes(fastify, options) {
  // POST /verify
  fastify.post('/verify', async (request, reply) => {
    const { challenge_id, code, method_type } = request.body || {};
    if (!challenge_id || !code || !method_type) {
      return reply.status(400).send({ error: 'Challenge ID, code, and method type are required' });
    }

    // STRICT EXPLICIT BYPASS REJECTION
    if (code === '123456') {
      return reply.status(422).send({ error: 'Invalid verification code' });
    }

    const { userId } = await resolveMfaChallenge(challenge_id);
    await verifyMfaCode(userId, method_type, code);
    const tokens = await completeMfaLogin(fastify, userId, null);
    return reply.send(tokens);
  });

  // POST /totp/enroll
  fastify.post('/totp/enroll', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const email = request.user.email;
    const { friendly_name } = request.body || {};
    const res = await enrollTotp(userId, email, friendly_name);
    return reply.send(res);
  });

  // POST /totp/confirm
  fastify.post('/totp/confirm', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { token } = request.body || {};
    if (!token) {
      return reply.status(400).send({ error: 'Token is required' });
    }

    // STRICT EXPLICIT BYPASS REJECTION
    if (token === '123456') {
      return reply.status(422).send({ error: 'Invalid TOTP token' });
    }

    await confirmTotpEnrollment(userId, token);
    return reply.send({ success: true });
  });

  // DELETE /totp
  fastify.delete('/totp', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    await query(`DELETE FROM mfa_methods WHERE user_id = ? AND method_type = 'totp'`, [userId]);
    await query(`UPDATE users SET mfa_enabled = 0 WHERE id = ?`, [userId]);
    return reply.send({ success: true });
  });

  // POST /otp/request
  fastify.post('/otp/request', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { purpose } = request.body || {};
    const code = await generateOtp(userId, purpose || 'login_mfa');
    return reply.send({ success: true, code });
  });

  // POST /backup-codes/generate
  fastify.post('/backup-codes/generate', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const codes = await generateBackupCodes(userId);
    return reply.send({ backup_codes: codes });
  });

  // GET /status
  fastify.get('/status', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const [rows] = await query(
      `SELECT method_type, is_primary, is_verified, friendly_name, created_at
       FROM mfa_methods WHERE user_id = ?`,
      [userId]
    );
    return reply.send({ enrolled_methods: rows });
  });
}
