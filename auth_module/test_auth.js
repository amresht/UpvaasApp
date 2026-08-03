import assert from 'assert';

const BASE_URL = 'http://localhost:3005';

async function runTests() {
  console.log('--- STARTING AUTHENTICATION SERVICE INTEGRATION TESTS ---');

  // 1. Register a new user
  console.log('\n[Test] Registering new user...');
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'jules_test@example.com',
      password: 'SecurePassword123!',
      full_name: 'Jules Tester',
      phone: '+15555555555'
    })
  });
  const regData = await regRes.json();
  console.log('Register response:', regRes.status, regData);
  assert.strictEqual(regRes.status, 201);
  assert.ok(regData.userId);

  // 2. Login
  console.log('\n[Test] Logging in...');
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'jules_test@example.com',
      password: 'SecurePassword123!',
      device_id: 'device_iphone_15'
    })
  });
  const loginData = await loginRes.json();
  console.log('Login response:', loginRes.status, loginData);
  assert.strictEqual(loginRes.status, 200);
  assert.ok(loginData.access_token);
  assert.ok(loginData.refresh_token);

  const accessToken = loginData.access_token;

  // 3. Get profile (/auth/me)
  console.log('\n[Test] Retrieving current user profile...');
  const meRes = await fetch(`${BASE_URL}/auth/me`, {
    headers: { 'Authorization': `Bearer ${accessToken}` }
  });
  const meData = await meRes.json();
  console.log('Profile response:', meRes.status, meData);
  assert.strictEqual(meRes.status, 200);
  assert.strictEqual(meData.email, 'jules_test@example.com');
  assert.strictEqual(meData.full_name, 'Jules Tester');

  // 4. Test "123456" OTP confirm bypass block
  console.log('\n[Test] Testing "123456" TOTP confirm bypass block...');
  const totpConfirmRes = await fetch(`${BASE_URL}/mfa/totp/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`
    },
    body: JSON.stringify({ token: '123456' })
  });
  const totpConfirmData = await totpConfirmRes.json();
  console.log('TOTP confirm "123456" response:', totpConfirmRes.status, totpConfirmData);
  assert.strictEqual(totpConfirmRes.status, 422);

  // 5. Test "123456" MFA verify bypass block
  console.log('\n[Test] Testing "123456" MFA verify bypass block...');
  const verifyRes = await fetch(`${BASE_URL}/mfa/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challenge_id: 'some_challenge_uuid',
      code: '123456',
      method_type: 'totp'
    })
  });
  const verifyData = await verifyRes.json();
  console.log('MFA verify "123456" response:', verifyRes.status, verifyData);
  assert.strictEqual(verifyRes.status, 422);

  console.log('\n--- ALL AUTHENTICATION SERVICE TESTS PASSED SUCCESSFULY ---');
}

runTests().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
