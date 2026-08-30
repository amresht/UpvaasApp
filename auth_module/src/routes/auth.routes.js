import {
  register, login, refreshTokens, logout,
  requestPasswordReset, resetPassword
} from '../services/auth.service.js';
import { queryOne, query } from '../db/pool.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';

export async function authRoutes(fastify, opts) {
  const authenticate = async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized' });
    }
  };

  fastify.post('/register', async (request, reply) => {
    const result = await register(request.body ?? {});
    return reply.status(201).send(result);
  });

  fastify.post('/login', async (request, reply) => {
    const dto = { ...(request.body ?? {}), ip: request.ip };
    const result = await login(fastify, dto);
    return reply.send(result);
  });

  fastify.post('/refresh', async (request, reply) => {
    const { refresh_token } = request.body ?? {};
    if (!refresh_token) {
      return reply.status(400).send({ error: 'refresh_token is required' });
    }
    const result = await refreshTokens(fastify, refresh_token);
    return reply.send(result);
  });

  fastify.post('/logout', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const jti = request.user.jti;
    const { refresh_token } = request.body ?? {};
    await logout(jti, refresh_token, userId);
    return reply.send({ message: 'Logged out successfully' });
  });

  fastify.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const user = await queryOne(
      `SELECT id, uuid, email, full_name, phone, is_active, mfa_enabled, created_at FROM users WHERE id = ?`,
      [userId]
    );
    if (!user) return reply.status(404).send({ error: 'User not found' });
    return reply.send(user);
  });

  fastify.post('/password/change', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { current_password, new_password } = request.body ?? {};
    if (!current_password || !new_password) {
      return reply.status(400).send({ error: 'Current password and new password are required' });
    }
    const user = await queryOne(`SELECT password_hash FROM users WHERE id = ?`, [userId]);
    if (!user || !(await verifyPassword(user.password_hash, current_password))) {
      return reply.status(401).send({ error: 'Invalid current password' });
    }
    const newHash = await hashPassword(new_password);
    await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, userId]);
    return reply.send({ message: 'Password updated successfully' });
  });

  fastify.post('/password/reset-request', async (request, reply) => {
    const { email } = request.body ?? {};
    if (!email) return reply.status(400).send({ error: 'Email is required' });
    const rawToken = await requestPasswordReset(email);
    return reply.send({ message: 'If email exists, reset link has been sent', token: rawToken });
  });

  fastify.post('/password/reset', async (request, reply) => {
    const { token, new_password } = request.body ?? {};
    if (!token || !new_password) {
      return reply.status(400).send({ error: 'Token and new_password are required' });
    }
    await resetPassword(token, new_password);
    return reply.send({ message: 'Password reset successfully' });
  });
}
