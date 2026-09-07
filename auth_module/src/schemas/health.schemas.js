// src/schemas/health.schemas.js

export const healthSchema = {
  tags: ['Health'],
  summary: 'Health check endpoint',
  response: {
    200: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        mariadb: { type: 'string' },
        redis: { type: 'string' },
        timestamp: { type: 'string' },
      },
    },
  },
};
