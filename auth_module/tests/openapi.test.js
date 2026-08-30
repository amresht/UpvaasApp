import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server.js';

describe('OpenAPI Specification Generation Tests', () => {
  test('dynamic OpenAPI spec is exposed and valid', async () => {
    const app = await buildApp({ skipRateLimit: true });
    await app.ready();

    const response = await app.inject({
      method: 'GET',
      url: '/openapi.json',
    });

    assert.equal(response.statusCode, 200);
    const spec = JSON.parse(response.payload);

    assert.equal(spec.openapi, '3.0.3');
    assert.equal(spec.info.title, 'Upvaas App Auth API');

    // Required route paths
    const expectedPaths = [
      '/auth/register',
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/me',
      '/auth/password/change',
      '/auth/password/reset-request',
      '/auth/password/reset',
      '/mfa/verify',
      '/mfa/totp/enroll',
      '/mfa/totp/confirm',
      '/mfa/totp',
      '/mfa/otp/request',
      '/mfa/backup-codes/generate',
      '/mfa/status',
      '/devices',
      '/devices/register',
      '/devices/{deviceId}/trust',
      '/devices/{deviceId}',
      '/health',
    ];

    for (const path of expectedPaths) {
      assert.ok(spec.paths[path], `OpenAPI specification missing path: ${path}`);
    }

    await app.close();
  });
});
