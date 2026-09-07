// src/routes/device.routes.js
import * as deviceService from '../services/device.service.js';
import * as schemas from '../schemas/device.schemas.js';

export async function deviceRoutes(fastify) {
  fastify.get('/', { schema: schemas.listDevicesSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const devices = await deviceService.listDevices(userId);
    return reply.status(200).send(devices);
  });

  fastify.post('/register', { schema: schemas.registerDeviceSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const device = await deviceService.registerDevice(userId, req.body);
    return reply.status(200).send(device);
  });

  fastify.post('/:deviceId/trust', { schema: schemas.trustDeviceSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await deviceService.trustDevice(userId, req.params.deviceId);
    return reply.status(200).send(result);
  });

  fastify.delete('/:deviceId', { schema: schemas.deleteDeviceSchema }, async (req, reply) => {
    await req.jwtVerify();
    const userId = parseInt(req.user.sub, 10);
    const result = await deviceService.removeDevice(userId, req.params.deviceId);
    return reply.status(200).send(result);
  });
}
