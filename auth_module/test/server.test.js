// test/server.test.js
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

describe('Fastify Auth Server & OpenAPI Contracts', () => {
  let app;

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer({ logger: false });
    await app.ready();
  });

  after(async () => {
    if (app) await app.close();
  });

  test('GET /openapi.json exports valid OpenAPI 3.0 specification', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/openapi.json',
    });

    assert.equal(res.statusCode, 200);
    const spec = JSON.parse(res.payload);
    assert.equal(spec.openapi, '3.0.0');
    assert.ok(spec.paths['/health'], 'Health path missing from OpenAPI spec');
    assert.ok(spec.paths['/auth/register'], 'Register path missing from OpenAPI spec');
    assert.ok(spec.paths['/auth/login'], 'Login path missing from OpenAPI spec');
    assert.ok(spec.paths['/mfa/verify'], 'MFA verify path missing from OpenAPI spec');
    assert.ok(spec.paths['/devices/'] || spec.paths['/devices'], 'Devices path missing from OpenAPI spec');
  });

  test('POST /auth/register rejects malformed body with HTTP 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'invalid-email-format',
        password: '123', // password too short (< 8)
      },
    });

    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.payload);
    assert.equal(body.error, 'Bad Request');
    assert.ok(body.message);
  });

  test('Full auth lifecycle: register, login, refresh, profile, logout', async () => {
    const testEmail = `testuser_${Date.now()}@example.com`;
    const testPassword = 'StrongPassword123!';

    // 1. Register
    const regRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: testEmail, password: testPassword, full_name: 'Test User' },
    });
    assert.equal(regRes.statusCode, 201);
    const regBody = JSON.parse(regRes.payload);
    assert.ok(regBody.user_id);

    // 2. Login
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: testEmail, password: testPassword, device_id: 'dev-123' },
    });
    assert.equal(loginRes.statusCode, 200);
    const loginBody = JSON.parse(loginRes.payload);
    assert.ok(loginBody.access_token);
    assert.ok(loginBody.refresh_token);

    // 3. Get profile
    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${loginBody.access_token}` },
    });
    assert.equal(meRes.statusCode, 200);
    const meBody = JSON.parse(meRes.payload);
    assert.equal(meBody.email, testEmail);

    // 4. Refresh token
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refresh_token: loginBody.refresh_token },
    });
    assert.equal(refreshRes.statusCode, 200);
    const refreshBody = JSON.parse(refreshRes.payload);
    assert.ok(refreshBody.access_token);
    assert.ok(refreshBody.refresh_token);

    // 5. Logout
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${refreshBody.access_token}` },
      payload: { refresh_token: refreshBody.refresh_token },
    });
    assert.equal(logoutRes.statusCode, 200);
  });

  test('GET /health returns health status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.ok(body.status);
    assert.ok(body.mariadb);
    assert.ok(body.redis);
  });
});
