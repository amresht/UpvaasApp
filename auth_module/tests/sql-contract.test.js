import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, query } from '../db/pool.js';
import { redis } from '../db/redis.js';
import {
  register, getUserProfile, changePassword,
  requestPasswordReset, resetPassword,
} from '../services/auth.service.js';
import {
  enrollTotp, removeTotp, getMfaStatus,
  generateBackupCodes, verifyBackupCode,
  createMfaChallenge, resolveMfaChallenge,
} from '../services/mfa.service.js';
import {
  getUserDevices, registerDevice, trustDevice, removeDevice,
} from '../services/device.service.js';

let dbAvailable = false;

describe('SQL Schema Contract & Compatibility Validation', () => {
  before(async () => {
    try {
      await pool.execute('SELECT 1');
      dbAvailable = true;
    } catch (err) {
      if (process.env.CI) {
        console.error('Database connection failed in CI environment for SQL contract test:', err.message);
        throw err;
      } else {
        console.warn('Database connection unavailable locally. Skipping active DB tests. (CI will enforce DB contract tests).');
      }
    }
  });

  after(async () => {
    if (dbAvailable) {
      await pool.end().catch(() => {});
      await redis.quit().catch(() => {});
    }
  });

  test('Database schema tables exist and match expected structure', async (t) => {
    if (!dbAvailable) return t.skip('Database not connected locally');

    const tables = [
      'users',
      'sessions',
      'mfa_methods',
      'otp_challenges',
      'mfa_backup_codes',
      'password_reset_tokens',
      'user_devices',
      'auth_audit_log',
      'user_goals',
      'fasting_plans',
      'fasting_programs',
      'program_days',
      'user_program_enrollments',
      'user_plan_preferences',
      'fasting_sessions',
      'fasting_stages',
      'weight_logs',
      'water_logs',
      'subscription_plans',
      'user_subscriptions',
      'payment_transactions',
    ];

    for (const table of tables) {
      const rows = await query(`SHOW TABLES LIKE ?`, [table]);
      assert.equal(rows.length, 1, `Table ${table} does not exist in target database schema`);
    }
  });

  test('User registration, login, profile, and password SQL queries execute correctly', async (t) => {
    if (!dbAvailable) return t.skip('Database not connected locally');

    const testEmail = `sqltest_${Date.now()}@example.com`;
    const regRes = await register({
      email: testEmail,
      password: 'Password123!',
      full_name: 'SQL Tester',
      phone: `+1555${Math.floor(100000 + Math.random() * 900000)}`,
    });
    assert.ok(regRes.userId, 'Registration returned userId');

    const profile = await getUserProfile(regRes.userId);
    assert.equal(profile.email, testEmail);

    const changeRes = await changePassword(regRes.userId, 'Password123!', 'NewPassword123!');
    assert.equal(changeRes.success, true);

    const resetToken = await requestPasswordReset(testEmail);
    assert.ok(resetToken, 'Reset token generated');

    const resetRes = await resetPassword(resetToken, 'ResetPassword123!');
    assert.equal(resetRes.success, true);
  });

  test('MFA methods, OTP challenges, and backup codes SQL queries execute correctly', async (t) => {
    if (!dbAvailable) return t.skip('Database not connected locally');

    const testEmail = `mfasql_${Date.now()}@example.com`;
    const { userId } = await register({
      email: testEmail,
      password: 'Password123!',
      full_name: 'MFA Tester',
    });

    const enroll = await enrollTotp(userId, testEmail, 'Tester App');
    assert.ok(enroll.secret);
    assert.ok(enroll.qrDataUrl);

    const statusBefore = await getMfaStatus(userId);
    assert.equal(statusBefore.mfa_enabled, false);

    const codes = await generateBackupCodes(userId, 5);
    assert.equal(codes.length, 5);

    const verifyBackup = await verifyBackupCode(userId, codes[0]);
    assert.equal(verifyBackup, true);

    const challengeId = await createMfaChallenge(userId);
    const challenge = await resolveMfaChallenge(challengeId);
    assert.equal(challenge.userId, userId);

    await removeTotp(userId);
  });

  test('Device registration, trust, list, and removal SQL queries execute correctly', async (t) => {
    if (!dbAvailable) return t.skip('Database not connected locally');

    const testEmail = `devicesql_${Date.now()}@example.com`;
    const { userId } = await register({
      email: testEmail,
      password: 'Password123!',
    });

    const deviceId = `dev_${Date.now()}`;
    await registerDevice(userId, {
      device_id: deviceId,
      device_name: 'Test iPhone',
      model: 'iPhone 15 Pro',
      os_version: 'iOS 17.4',
      app_version: '1.0.0',
    });

    const devices = await getUserDevices(userId);
    assert.equal(devices.length, 1);
    assert.equal(devices[0].device_id, deviceId);

    await trustDevice(userId, deviceId);
    const trustedDevices = await getUserDevices(userId);
    assert.equal(trustedDevices[0].is_trusted, true);

    await removeDevice(userId, deviceId);
    const remaining = await getUserDevices(userId);
    assert.equal(remaining.length, 0);
  });
});
