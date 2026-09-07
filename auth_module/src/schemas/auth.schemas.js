// src/schemas/auth.schemas.js

export const registerSchema = {
  tags: ['Auth'],
  summary: 'Create account',
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string', minLength: 8 },
      full_name: { type: 'string' },
      phone: { type: 'string' },
    },
    additionalProperties: false,
  },
  response: {
    201: {
      type: 'object',
      properties: {
        user_id: { type: 'integer' },
        email: { type: 'string' },
        message: { type: 'string' },
      },
    },
    400: {
      type: 'object',
      properties: {
        error: { type: 'string' },
        message: { type: 'string' },
      },
    },
    409: {
      type: 'object',
      properties: {
        error: { type: 'string' },
      },
    },
  },
};

export const loginSchema = {
  tags: ['Auth'],
  summary: 'Login user',
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string' },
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
        access_token: { type: 'string' },
        refresh_token: { type: 'string' },
        mfa_required: { type: 'boolean' },
        challenge_id: { type: 'string' },
      },
    },
    400: {
      type: 'object',
      properties: {
        error: { type: 'string' },
        message: { type: 'string' },
      },
    },
    401: {
      type: 'object',
      properties: {
        error: { type: 'string' },
      },
    },
  },
};

export const refreshSchema = {
  tags: ['Auth'],
  summary: 'Rotate refresh token',
  body: {
    type: 'object',
    required: ['refresh_token'],
    properties: {
      refresh_token: { type: 'string', minLength: 1 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        access_token: { type: 'string' },
        refresh_token: { type: 'string' },
      },
    },
    400: {
      type: 'object',
      properties: {
        error: { type: 'string' },
        message: { type: 'string' },
      },
    },
    401: {
      type: 'object',
      properties: {
        error: { type: 'string' },
      },
    },
  },
};

export const logoutSchema = {
  tags: ['Auth'],
  summary: 'Revoke session / logout',
  body: {
    type: 'object',
    properties: {
      refresh_token: { type: 'string' },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
  },
};

export const meSchema = {
  tags: ['Auth'],
  summary: 'Get current user profile',
  response: {
    200: {
      type: 'object',
      properties: {
        user_id: { type: 'integer' },
        email: { type: 'string' },
        full_name: { type: ['string', 'null'] },
        phone_number: { type: ['string', 'null'] },
        is_email_verified: { type: 'boolean' },
        created_at: { type: 'string' },
      },
    },
  },
};

export const passwordChangeSchema = {
  tags: ['Auth'],
  summary: 'Change password',
  body: {
    type: 'object',
    required: ['current_password', 'new_password'],
    properties: {
      current_password: { type: 'string' },
      new_password: { type: 'string', minLength: 8 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
    400: {
      type: 'object',
      properties: {
        error: { type: 'string' },
        message: { type: 'string' },
      },
    },
  },
};

export const passwordResetRequestSchema = {
  tags: ['Auth'],
  summary: 'Request password reset',
  body: {
    type: 'object',
    required: ['email'],
    properties: {
      email: { type: 'string', format: 'email' },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
  },
};

export const passwordResetSchema = {
  tags: ['Auth'],
  summary: 'Complete password reset',
  body: {
    type: 'object',
    required: ['reset_token', 'new_password'],
    properties: {
      reset_token: { type: 'string' },
      new_password: { type: 'string', minLength: 8 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
    422: {
      type: 'object',
      properties: {
        error: { type: 'string' },
      },
    },
  },
};
