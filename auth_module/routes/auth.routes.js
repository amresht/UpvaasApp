import {
  register, login, refreshTokens, logout, getUserProfile,
  changePassword, requestPasswordReset, resetPassword,
} from '../services/auth.service.js';

export async function authRoutes(fastify) {
  // Helper for auth verification
  const authenticate = async (req) => {
    try {
      await req.jwtVerify();
    } catch (err) {
      throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    }
  };

  // POST /auth/register
  fastify.post('/register', {
    schema: {
      tags: ['Auth'],
      summary: 'Register a new user account',
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
          full_name: { type: 'string' },
          phone: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            userId: { type: 'number' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const res = await register(req.body);
    return reply.send(res);
  });

  // POST /auth/login
  fastify.post('/login', {
    schema: {
      tags: ['Auth'],
      summary: 'Authenticate user with email and password',
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
          device_id: { type: 'string' },
        },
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
      },
    },
  }, async (req, reply) => {
    const res = await login(fastify, { ...req.body, ip: req.ip });
    return reply.send(res);
  });

  // POST /auth/refresh
  fastify.post('/refresh', {
    schema: {
      tags: ['Auth'],
      summary: 'Rotate refresh token and get new access token',
      body: {
        type: 'object',
        required: ['refresh_token'],
        properties: {
          refresh_token: { type: 'string' },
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
    const res = await refreshTokens(fastify, req.body.refresh_token);
    return reply.send(res);
  });

  // POST /auth/logout
  fastify.post('/logout', {
    preHandler: [authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Revoke active refresh token and access token',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          refresh_token: { type: 'string' },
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
    await logout(req.user.jti, req.body?.refresh_token, req.user.sub);
    return reply.send({ success: true });
  });

  // GET /auth/me
  fastify.get('/me', {
    preHandler: [authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Get current logged in user profile',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'number' },
            uuid: { type: 'string' },
            email: { type: 'string' },
            full_name: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            is_active: { type: 'boolean' },
            is_email_verified: { type: 'boolean' },
            mfa_enabled: { type: 'boolean' },
            created_at: { type: 'string' },
            updated_at: { type: 'string' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const profile = await getUserProfile(req.user.sub);
    return reply.send(profile);
  });

  // POST /auth/password/change
  fastify.post('/password/change', {
    preHandler: [authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Change password for logged in user',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['current_password', 'new_password'],
        properties: {
          current_password: { type: 'string' },
          new_password: { type: 'string', minLength: 8 },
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
    const res = await changePassword(req.user.sub, req.body.current_password, req.body.new_password);
    return reply.send(res);
  });

  // POST /auth/password/reset-request
  fastify.post('/password/reset-request', {
    schema: {
      tags: ['Auth'],
      summary: 'Request password reset token via email',
      body: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            reset_token: { type: 'string' },
          },
        },
      },
    },
  }, async (req, reply) => {
    const resetToken = await requestPasswordReset(req.body.email);
    return reply.send({
      message: 'If the email exists, a password reset link has been dispatched.',
      reset_token: resetToken,
    });
  });

  // POST /auth/password/reset
  fastify.post('/password/reset', {
    schema: {
      tags: ['Auth'],
      summary: 'Complete password reset using reset token',
      body: {
        type: 'object',
        required: ['reset_token', 'new_password'],
        properties: {
          reset_token: { type: 'string' },
          new_password: { type: 'string', minLength: 8 },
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
    const res = await resetPassword(req.body.reset_token, req.body.new_password);
    return reply.send(res);
  });
}
