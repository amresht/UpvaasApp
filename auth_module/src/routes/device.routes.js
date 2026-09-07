// src/routes/device.routes.js
import { query } from '../db/pool.js';

export async function deviceRoutes(fastify) {
  fastify.get('/', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    const [devices] = await query('SELECT * FROM user_devices WHERE user_id = ?', [userId]).catch(() => [[]]);
    return reply.send({ devices });
  });
}
