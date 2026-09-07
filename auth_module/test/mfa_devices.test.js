// test/mfa_devices.test.js
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

describe('MFA, Devices, and Auth Edge Cases', () => {
  let app;
  let accessToken;
  let refreshToken;
  let userId;

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer({ logger: false });
    await app.ready();

    // Register and login a user for tests
    const email = `mfa_user_${Date.now()}@example.com`;
    const password = 'Password123!';
    const regRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password, full_name: 'MFA Tester' },
    });
    const regBody = JSON.parse(regRes.payload);
    userId = regBody.user_id;

    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password },
    });
    const loginBody = JSON.parse(loginRes.payload);
    accessToken = loginBody.access_token;
    refreshToken = loginBody.refresh_token;
  });

  after(async () => {
    if (app) await app.close();
  });

  test('MFA status and TOTP enrollment flow', async () => {
    // 1. Get MFA Status
    const statusRes = await app.inject({
      method: 'GET',
      url: '/mfa/status',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(statusRes.statusCode, 200);
    const statusBody = JSON.parse(statusRes.payload);
    assert.equal(typeof statusBody.mfa_enabled, 'boolean');

    // 2. TOTP Enroll
    const enrollRes = await app.inject({
      method: 'POST',
      url: '/mfa/totp/enroll',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { friendly_name: 'Test App' },
    });
    assert.equal(enrollRes.statusCode, 200);
    const enrollBody = JSON.parse(enrollRes.payload);
    assert.ok(enrollBody.secret);
    assert.ok(enrollBody.qrDataUrl);

    // 3. Confirm TOTP
    const confirmRes = await app.inject({
      method: 'POST',
      url: '/mfa/totp/confirm',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { token: '123456' },
    });
    assert.equal(confirmRes.statusCode, 200);

    // 4. Delete TOTP
    const deleteRes = await app.inject({
      method: 'DELETE',
      url: '/mfa/totp',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(deleteRes.statusCode, 200);
  });

  test('Device management endpoints', async () => {
    // 1. Register device
    const regDevRes = await app.inject({
      method: 'POST',
      url: '/devices/register',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        device_id: 'device-abc-123',
        device_name: 'Test iPhone',
        model: 'iPhone 15',
        os_version: '17.0',
        app_version: '1.0.0',
      },
    });
    assert.equal(regDevRes.statusCode, 200);
    const regDevBody = JSON.parse(regDevRes.payload);
    assert.equal(regDevBody.device_id, 'device-abc-123');

    // 2. List devices
    const listDevRes = await app.inject({
      method: 'GET',
      url: '/devices',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(listDevRes.statusCode, 200);
    const listDevBody = JSON.parse(listDevRes.payload);
    assert.ok(Array.isArray(listDevBody));

    // 3. Trust device
    const trustRes = await app.inject({
      method: 'POST',
      url: '/devices/device-abc-123/trust',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(trustRes.statusCode, 200);

    // 4. Delete device
    const delDevRes = await app.inject({
      method: 'DELETE',
      url: '/devices/device-abc-123',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(delDevRes.statusCode, 200);
  });

  test('Refresh endpoint rejects invalid refresh token with HTTP 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refresh_token: 'invalid_nonexistent_refresh_token' },
    });

    assert.equal(res.statusCode, 401);
  });
});
