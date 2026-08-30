import {
  enrollTotp, confirmTotpEnrollment, removeTotp, generateOtp,
  generateBackupCodes, getMfaStatus, resolveMfaChallenge, verifyMfaCode,
} from '../services/mfa.service.js';
import { completeMfaLogin } from '../services/auth.service.js';

export async function mfaRoutes(fastify) {
  const authenticate = async (req) => {
    try {
      await req.jwtVerify();
    } catch {
      throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    }
  };

  // POST /mfa/verify
  fastify.post('/verify', {
    schema: {
      tags: ['MFA'],
      summary: 'Complete MFA verification challenge following login',
      body: {
        type: 'object',
        required: ['challenge_id', 'code', 'method_type'],
        properties: {
          challenge_id: { type: 'string' },
          code: { type: 'string' },
          method_type: { type: 'string', enum: ['totp', 'sms', 'email', 'backup_code'] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            access_token: { type: 'string' },
            refresh_token: { type: 'string' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const { challenge_id, code, method_type } = req.body;
    const challenge = await resolveMfaChallenge(challenge_id);
    await verifyMfaCode(challenge.userId, method_type, code);
    const tokens = await completeMfaLogin(fastify, challenge.userId, method_type);
    return reply.send(tokens);
  });

  // POST /mfa/totp/enroll
  fastify.post('/totp/enroll', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Begin TOTP enrollment',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          friendly_name: { type: 'string' },
        },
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
    },
  }, async (req, reply) => {
    const res = await enrollTotp(req.user.sub, req.user.email, req.body?.friendly_name);
    return reply.send(res);
  });

  // POST /mfa/totp/confirm
  fastify.post('/totp/confirm', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Confirm TOTP enrollment with first token',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['token'],
        properties: {
          token: { type: 'string' },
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
    const ok = await confirmTotpEnrollment(req.user.sub, req.body.token);
    return reply.send({ success: ok });
  });

  // DELETE /mfa/totp
  fastify.delete('/totp', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Remove TOTP MFA method',
      security: [{ bearerAuth: [] }],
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
    const ok = await removeTotp(req.user.sub);
    return reply.send({ success: ok });
  });

  // POST /mfa/otp/request
  fastify.post('/otp/request', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Request OTP challenge code via SMS or Email',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['purpose'],
        properties: {
          purpose: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            code: { type: 'string' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const code = await generateOtp(req.user.sub, req.body.purpose);
    return reply.send({ success: true, code });
  });

  // POST /mfa/backup-codes/generate
  fastify.post('/backup-codes/generate', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Generate 10 single-use emergency backup codes',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            codes: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
      },
    },
  }, async (req, reply) => {
    const codes = await generateBackupCodes(req.user.sub);
    return reply.send({ codes });
  });

  // GET /mfa/status
  fastify.get('/status', {
    preHandler: [authenticate],
    schema: {
      tags: ['MFA'],
      summary: 'Get enrolled MFA methods and status',
      security: [{ bearerAuth: [] }],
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
                  id: { type: 'number' },
                  method_type: { type: 'string' },
                  is_primary: { type: 'boolean' },
                  is_verified: { type: 'boolean' },
                  friendly_name: { type: 'string', nullable: true },
                  last_used_at: { type: 'string', nullable: true },
                  created_at: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  }, async (req, reply) => {
    const status = await getMfaStatus(req.user.sub);
    return reply.send(status);
  });
}
