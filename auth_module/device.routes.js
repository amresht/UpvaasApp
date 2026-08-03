import { query } from './pool.js';

export async function deviceRoutes(fastify, options) {
  // GET /
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const [rows] = await query(
      `SELECT id, device_id, device_name, model, os_version, app_version, is_trusted, last_seen_at, created_at
       FROM user_devices WHERE user_id = ?`,
      [userId]
    );
    return reply.send(rows);
  });

  // POST /register
  fastify.post('/register', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { device_id, device_name, model, os_version, app_version } = request.body || {};
    if (!device_id) {
      return reply.status(400).send({ error: 'Device ID is required' });
    }
    await query(
      `INSERT INTO user_devices (user_id, device_id, device_name, model, os_version, app_version, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         device_name  = COALESCE(VALUES(device_name), device_name),
         os_version   = COALESCE(VALUES(os_version),  os_version),
         app_version  = COALESCE(VALUES(app_version), app_version),
         last_seen_at = NOW()`,
      [userId, device_id, device_name, model, os_version, app_version]
    );
    return reply.send({ success: true });
  });

  // POST /:deviceId/trust
  fastify.post('/:deviceId/trust', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { deviceId } = request.params;
    await query(`UPDATE user_devices SET is_trusted = 1 WHERE user_id = ? AND device_id = ?`, [userId, deviceId]);
    return reply.send({ success: true });
  });

  // DELETE /:deviceId
  fastify.delete('/:deviceId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { deviceId } = request.params;
    await query(`DELETE FROM user_devices WHERE user_id = ? AND device_id = ?`, [userId, deviceId]);
    return reply.send({ success: true });
  });
}
