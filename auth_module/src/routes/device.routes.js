import { listDevices, registerDevice, trustDevice, removeDevice } from '../services/device.service.js';

export async function deviceRoutes(fastify, opts) {
  const authenticate = async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized' });
    }
  };

  fastify.get('/', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const devices = await listDevices(userId);
    return reply.send({ devices });
  });

  fastify.post('/register', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const dto = request.body ?? {};
    if (!dto.device_id) return reply.status(400).send({ error: 'device_id is required' });
    const result = await registerDevice(userId, dto);
    return reply.send(result);
  });

  fastify.post('/:deviceId/trust', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { deviceId } = request.params;
    const result = await trustDevice(userId, deviceId);
    return reply.send(result);
  });

  fastify.delete('/:deviceId', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { deviceId } = request.params;
    const result = await removeDevice(userId, deviceId);
    return reply.send(result);
  });
}
