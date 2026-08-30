import {
  getUserDevices, registerDevice, trustDevice, removeDevice,
} from '../services/device.service.js';

export async function deviceRoutes(fastify) {
  const authenticate = async (req) => {
    try {
      await req.jwtVerify();
    } catch {
      throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    }
  };

  // GET /devices
  fastify.get('', {
    preHandler: [authenticate],
    schema: {
      tags: ['Devices'],
      summary: 'List user registered devices',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              device_id: { type: 'string' },
              device_name: { type: 'string', nullable: true },
              model: { type: 'string', nullable: true },
              os_version: { type: 'string', nullable: true },
              app_version: { type: 'string', nullable: true },
              is_trusted: { type: 'boolean' },
              trusted_at: { type: 'string', nullable: true },
              last_seen_at: { type: 'string' },
              created_at: { type: 'string' },
            },
          },
        },
      },
    },
  }, async (req, reply) => {
    const devices = await getUserDevices(req.user.sub);
    return reply.send(devices);
  });

  // POST /devices/register
  fastify.post('/register', {
    preHandler: [authenticate],
    schema: {
      tags: ['Devices'],
      summary: 'Register or update user device',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['device_id'],
        properties: {
          device_id: { type: 'string' },
          device_name: { type: 'string' },
          model: { type: 'string' },
          os_version: { type: 'string' },
          app_version: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            device_id: { type: 'string' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const res = await registerDevice(req.user.sub, req.body);
    return reply.send(res);
  });

  // POST /devices/:deviceId/trust
  fastify.post('/:deviceId/trust', {
    preHandler: [authenticate],
    schema: {
      tags: ['Devices'],
      summary: 'Mark device as trusted',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['deviceId'],
        properties: {
          deviceId: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const res = await trustDevice(req.user.sub, req.params.deviceId);
    return reply.send(res);
  });

  // DELETE /devices/:deviceId
  fastify.delete('/:deviceId', {
    preHandler: [authenticate],
    schema: {
      tags: ['Devices'],
      summary: 'Remove registered device',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['deviceId'],
        properties: {
          deviceId: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const res = await removeDevice(req.user.sub, req.params.deviceId);
    return reply.send(res);
  });
}
