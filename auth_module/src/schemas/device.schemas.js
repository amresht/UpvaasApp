// src/schemas/device.schemas.js

export const listDevicesSchema = {
  tags: ['Devices'],
  summary: 'List user registered devices',
  response: {
    200: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          device_id: { type: 'string' },
          device_name: { type: ['string', 'null'] },
          model: { type: ['string', 'null'] },
          os_version: { type: ['string', 'null'] },
          app_version: { type: ['string', 'null'] },
          is_trusted: { type: 'boolean' },
          last_seen_at: { type: 'string' },
        },
      },
    },
  },
};

export const registerDeviceSchema = {
  tags: ['Devices'],
  summary: 'Register or update device',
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
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        device_id: { type: 'string' },
        device_name: { type: 'string' },
        model: { type: 'string' },
        os_version: { type: 'string' },
        app_version: { type: 'string' },
        is_trusted: { type: 'boolean' },
        last_seen_at: { type: 'string' },
      },
    },
  },
};

export const trustDeviceSchema = {
  tags: ['Devices'],
  summary: 'Mark device as trusted',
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
        message: { type: 'string' },
        device_id: { type: 'string' },
        is_trusted: { type: 'boolean' },
      },
    },
  },
};

export const deleteDeviceSchema = {
  tags: ['Devices'],
  summary: 'Remove device',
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
        message: { type: 'string' },
        device_id: { type: 'string' },
      },
    },
  },
};
