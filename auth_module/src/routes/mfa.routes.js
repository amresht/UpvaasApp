import {
  resolveMfaChallenge, verifyMfaCode, enrollTotp, confirmTotpEnrollment,
  generateOtp, generateBackupCodes
} from '../services/mfa.service.js';
import { completeMfaLogin } from '../services/auth.service.js';
import { query, queryOne } from '../db/pool.js';

export async function mfaRoutes(fastify, opts) {
  const authenticate = async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized' });
    }
  };

  fastify.post('/verify', async (request, reply) => {
    const { challenge_id, code, method_type } = request.body ?? {};
    if (!challenge_id || !code || !method_type) {
      return reply.status(400).send({ error: 'challenge_id, code, and method_type are required' });
    }
    const challenge = await resolveMfaChallenge(challenge_id);
    await verifyMfaCode(challenge.userId, method_type, code);
    const tokens = await completeMfaLogin(fastify, challenge.userId, method_type);
    return reply.send(tokens);
  });

  fastify.post('/totp/enroll', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const email = request.user.email;
    const { friendly_name } = request.body ?? {};
    const result = await enrollTotp(userId, email, friendly_name);
    return reply.send(result);
  });

  fastify.post('/totp/confirm', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { token } = request.body ?? {};
    if (!token) return reply.status(400).send({ error: 'token is required' });
    await confirmTotpEnrollment(userId, token);
    return reply.send({ message: 'TOTP enrolled and verified' });
  });

  fastify.delete('/totp', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    await query(`DELETE FROM mfa_methods WHERE user_id = ? AND method_type = 'totp'`, [userId]);
    const methods = await queryOne(`SELECT COUNT(*) as cnt FROM mfa_methods WHERE user_id = ? AND is_verified = 1`, [userId]);
    if (!methods || methods.cnt === 0) {
      await query(`UPDATE users SET mfa_enabled = 0 WHERE id = ?`, [userId]);
    }
    return reply.send({ message: 'TOTP removed successfully' });
  });

  fastify.post('/otp/request', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { purpose } = request.body ?? {};
    const otpPurpose = purpose ?? 'login_mfa';
    const code = await generateOtp(userId, otpPurpose);
    return reply.send({ message: 'OTP generated', code });
  });

  fastify.post('/backup-codes/generate', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const codes = await generateBackupCodes(userId, 10);
    return reply.send({ backup_codes: codes });
  });

  fastify.get('/status', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const methods = await query(
      `SELECT id, method_type, friendly_name, is_primary, is_verified, last_used_at, created_at
       FROM mfa_methods WHERE user_id = ?`,
      [userId]
    );
    return reply.send({ methods });
  });
}
