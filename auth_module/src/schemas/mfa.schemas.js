// src/schemas/mfa.schemas.js

export const mfaVerifySchema = {
  tags: ['MFA'],
  summary: 'Verify MFA challenge during login',
  body: {
    type: 'object',
    required: ['challenge_id', 'code', 'method_type'],
    properties: {
      challenge_id: { type: 'string' },
      code: { type: 'string', minLength: 4 },
      method_type: { type: 'string', enum: ['totp', 'sms', 'email', 'backup_code'] },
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
    422: {
      type: 'object',
      properties: {
        error: { type: 'string' },
      },
    },
  },
};

export const totpEnrollSchema = {
  tags: ['MFA'],
  summary: 'Begin TOTP enrollment',
  body: {
    type: 'object',
    properties: {
      friendly_name: { type: 'string' },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        secret: { type: 'string' },
        qrDataUrl: { type: 'string' },
      },
    },
  },
};

export const totpConfirmSchema = {
  tags: ['MFA'],
  summary: 'Confirm TOTP enrollment with code',
  body: {
    type: 'object',
    required: ['token'],
    properties: {
      token: { type: 'string', minLength: 6, maxLength: 6 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        verified: { type: 'boolean' },
      },
    },
  },
};

export const totpDeleteSchema = {
  tags: ['MFA'],
  summary: 'Remove TOTP enrollment',
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
  },
};

export const otpRequestSchema = {
  tags: ['MFA'],
  summary: 'Request SMS/Email OTP',
  body: {
    type: 'object',
    properties: {
      purpose: { type: 'string' },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        purpose: { type: 'string' },
      },
    },
  },
};

export const backupCodesGenerateSchema = {
  tags: ['MFA'],
  summary: 'Generate backup codes',
  response: {
    200: {
      type: 'object',
      properties: {
        backup_codes: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
  },
};

export const mfaStatusSchema = {
  tags: ['MFA'],
  summary: 'Get MFA status and enrolled methods',
  response: {
    200: {
      type: 'object',
      properties: {
        mfa_enabled: { type: 'boolean' },
        methods: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              method_type: { type: 'string' },
              is_verified: { type: 'boolean' },
              friendly_name: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
  },
};
