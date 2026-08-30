import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/server.js';
import { redis } from '../src/db/redis.js';
import { pool } from '../src/db/pool.js';

describe('Auth Backend Service Tests', () => {
  let app;

  before(async () => {
    app = await buildApp();
    await app.ready();
  });

  after(async () => {
    if (app) await app.close();
    await redis.quit().catch(() => {});
    await pool.end().catch(() => {});
  });

  test('Health check endpoint returns status object', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.ok('status' in body);
    assert.ok('mariadb' in body);
    assert.ok('redis' in body);
  });

  test('POST /auth/register requires body fields', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {},
    });

    assert.ok([400, 409, 500].includes(response.statusCode));
  });

  test('POST /auth/login handles invalid credentials', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nonexistent@example.com', password: 'wrongpassword' },
    });

    assert.ok([401, 500].includes(response.statusCode));
  });

  test('GET /auth/me returns 401 Unauthorized without token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
    });

    assert.equal(response.statusCode, 401);
  });

  test('GET /devices returns 401 Unauthorized without token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/devices',
    });

    assert.equal(response.statusCode, 401);
  });

  test('GET /mfa/status returns 401 Unauthorized without token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/mfa/status',
    });

    assert.equal(response.statusCode, 401);
  });
});
