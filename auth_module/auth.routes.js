import { register, login, refreshTokens, logout, requestPasswordReset, resetPassword } from './auth.service.js';
import { queryOne, query } from './pool.js';
import { hashPassword, verifyPassword } from './crypto.js';

export async function authRoutes(fastify, options) {
  // POST /register
  fastify.post('/register', async (request, reply) => {
    const { email, password, full_name, phone } = request.body || {};
    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }
    const res = await register({ email, password, full_name, phone });
    return reply.status(201).send(res);
  });

  // POST /login
  fastify.post('/login', async (request, reply) => {
    const { email, password, device_id, device_name, model, os_version, app_version } = request.body || {};
    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }
    const res = await login(fastify, {
      email,
      password,
      device_id,
      device_name,
      model,
      os_version,
      app_version,
      ip: request.ip
    });
    return reply.send(res);
  });

  // POST /refresh
  fastify.post('/refresh', async (request, reply) => {
    const { refresh_token } = request.body || {};
    if (!refresh_token) {
      return reply.status(400).send({ error: 'Refresh token is required' });
    }
    const res = await refreshTokens(fastify, refresh_token);
    return reply.send(res);
  });

  // POST /logout
  fastify.post('/logout', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { refresh_token } = request.body || {};
    const jti = request.user.jti;
    const userId = request.user.sub;
    await logout(jti, refresh_token, userId);
    return reply.send({ success: true });
  });

  // GET /me
  fastify.get('/me', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const user = await queryOne(
      `SELECT id, uuid, email, full_name, phone, mfa_enabled, created_at
       FROM users WHERE id = ? AND deleted_at IS NULL`,
      [userId]
    );
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }
    return reply.send(user);
  });

  // POST /password/change
  fastify.post('/password/change', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { current_password, new_password } = request.body || {};
    if (!current_password || !new_password) {
      return reply.status(400).send({ error: 'Current password and new password are required' });
    }
    const user = await queryOne(`SELECT password_hash FROM users WHERE id = ?`, [userId]);
    if (!user || !(await verifyPassword(user.password_hash, current_password))) {
      return reply.status(401).send({ error: 'Invalid current password' });
    }
    const newHash = await hashPassword(new_password);
    await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, userId]);
    // Revoke sessions
    await query(`UPDATE sessions SET is_active = 0 WHERE user_id = ?`, [userId]);
    return reply.send({ success: true });
  });

  // POST /password/reset-request
  fastify.post('/password/reset-request', async (request, reply) => {
    const { email } = request.body || {};
    if (!email) {
      return reply.status(400).send({ error: 'Email is required' });
    }
    const token = await requestPasswordReset(email);
    return reply.send({ success: true, token });
  });

  // POST /password/reset
  fastify.post('/password/reset', async (request, reply) => {
    const { token, new_password } = request.body || {};
    if (!token || !new_password) {
      return reply.status(400).send({ error: 'Token and new password are required' });
    }
    await resetPassword(token, new_password);
    return reply.send({ success: true });
  });
}
