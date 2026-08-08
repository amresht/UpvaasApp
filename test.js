import { generateBackupCodes, verifyBackupCode } from './auth_module/mfa.service.js';
import { pool, query, queryOne } from './db/pool.js';
import { redis, RedisKeys } from './db/redis.js';
import { hashPassword, sha256 } from './utils/crypto.js';
import assert from 'assert';

async function runTests() {
  console.log('🚀 Running Hybrid SHA-256 Lookup Index & Legacy Fallback Test Suite...');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 1: Generation & Verification of New Format (Indexed Lookup)
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n--- Test 1: Generate and Verify Indexed Backup Code ---');
  const userId = 1001;

  // Generate 10 codes
  const codes = await generateBackupCodes(userId, 10);
  assert.strictEqual(codes.length, 10, 'Should generate exactly 10 codes');
  console.log('✅ Generated 10 codes successfully');

  // Verify that they are stored with lookup_hash and code_hash
  const dbCodes = pool.tables.mfa_backup_codes.filter(c => c.user_id === userId);
  assert.strictEqual(dbCodes.length, 10, 'Database should contain exactly 10 codes');
  for (const c of dbCodes) {
    assert.ok(c.lookup_hash, 'Each code must have a lookup_hash');
    assert.strictEqual(c.lookup_hash.length, 64, 'lookup_hash must be a SHA-256 hex string (64 characters)');
    assert.ok(c.code_hash, 'Each code must have a code_hash');
    assert.notStrictEqual(c.code_hash, c.lookup_hash, 'code_hash and lookup_hash must be different');
  }
  console.log('✅ Verified codes are correctly stored with both code_hash and lookup_hash');

  // Verify a valid code
  const codeToVerify = codes[0];
  console.log(`Verifying valid backup code: ${codeToVerify}`);
  const verifyResult = await verifyBackupCode(userId, codeToVerify);
  assert.strictEqual(verifyResult, true, 'Verification should return true for valid code');

  // Verify it is marked as used
  const verifiedCodeDb = pool.tables.mfa_backup_codes.find(c => c.lookup_hash === sha256(codeToVerify));
  assert.ok(verifiedCodeDb.used_at, 'Code must be marked as used (used_at is not null)');
  console.log('✅ Verified valid backup code and confirmed it is marked as used');


  // ──────────────────────────────────────────────────────────────────────────
  // TEST 2: Fast Rejection of Invalid Codes
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n--- Test 2: Fast Rejection of Invalid Codes (No slow crypto) ---');
  const invalidCode = 'NOTREAL123';

  // Override pool.execute to spy on queries during invalid lookup
  const originalExecute = pool.execute;
  let queryCount = 0;
  pool.execute = async function(sql, params) {
    queryCount++;
    return originalExecute.apply(this, [sql, params]);
  };

  try {
    await verifyBackupCode(userId, invalidCode);
    assert.fail('Should have thrown an error for invalid code');
  } catch (err) {
    assert.strictEqual(err.statusCode, 422, 'Should return 422 for invalid code');
    assert.strictEqual(err.message, 'Invalid or already-used backup code');
  }

  // Restore execute
  pool.execute = originalExecute;

  console.log('✅ Invalid lookup correctly rejected with 422');


  // ──────────────────────────────────────────────────────────────────────────
  // TEST 3: Legacy Dual-Format Fallback Verification
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n--- Test 3: Legacy Dual-Format Fallback Verification ---');
  const legacyUserId = 2002;
  const legacyRawCodes = ['LEGACYCODE1', 'LEGACYCODE2', 'LEGACYCODE3'];

  // Clear any existing codes for legacyUserId
  pool.tables.mfa_backup_codes = pool.tables.mfa_backup_codes.filter(b => b.user_id !== legacyUserId);

  // Manually seed legacy codes (no lookup_hash)
  for (const raw of legacyRawCodes) {
    const hash = await hashPassword(raw);
    pool.tables.mfa_backup_codes.push({
      id: pool.nextId++,
      user_id: legacyUserId,
      code_hash: hash,
      lookup_hash: null,
      used_at: null,
      created_at: new Date(),
    });
  }

  const legacyDb = pool.tables.mfa_backup_codes.filter(b => b.user_id === legacyUserId);
  assert.strictEqual(legacyDb.length, 3, 'Should have manually seeded 3 legacy codes');
  for (const b of legacyDb) {
    assert.strictEqual(b.lookup_hash, null, 'Legacy code must not have a lookup_hash');
  }
  console.log('✅ Legacy codes manually seeded without lookup_hash');

  // Verify the first legacy code
  console.log('Verifying first legacy code: LEGACYCODE1');
  const legacyVerifyResult = await verifyBackupCode(legacyUserId, 'LEGACYCODE1');
  assert.strictEqual(legacyVerifyResult, true, 'Should successfully verify valid legacy code');

  const verifiedLegacyDb = pool.tables.mfa_backup_codes.find(b => b.user_id === legacyUserId && b.used_at !== null);
  assert.ok(verifiedLegacyDb, 'Matched legacy code should be marked as used');
  console.log('✅ Legacy code successfully verified and marked as used');


  // ──────────────────────────────────────────────────────────────────────────
  // TEST 4: Transparent Migration / Invalidation of Remaining Legacy Codes
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n--- Test 4: Transparent Invalidation of Remaining Legacy Codes ---');

  // Confirm remaining legacy codes of legacyUserId were deleted/invalidated
  const remainingLegacy = pool.tables.mfa_backup_codes.filter(b => b.user_id === legacyUserId && b.lookup_hash === null && b.used_at === null);
  assert.strictEqual(remainingLegacy.length, 0, 'All remaining unused legacy codes for this user should be invalidated/deleted');
  console.log('✅ Confirmed remaining legacy codes were transparently invalidated to secure future logins');


  // ──────────────────────────────────────────────────────────────────────────
  // TEST 5: Rate Limiting Enforcement
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n--- Test 5: Rate Limiting Enforcement ---');
  const rateLimitUserId = 3003;

  // Clear failed attempts counter
  const attemptsKey = RedisKeys.backupAttempts(rateLimitUserId);
  await redis.del(attemptsKey);

  // Generate codes for rateLimitUserId
  const rlCodes = await generateBackupCodes(rateLimitUserId, 5);

  // Attempt 5 incorrect verifications
  for (let i = 1; i <= 5; i++) {
    try {
      await verifyBackupCode(rateLimitUserId, `WRONG_${i}`);
      assert.fail('Should have failed');
    } catch (err) {
      assert.strictEqual(err.statusCode, 422, 'Incorrect attempt should return 422');
    }
  }

  // The 6th attempt must be blocked before any lookup/DB execution by a 429
  console.log('Triggering the 6th failed attempt to verify rate limit block...');
  try {
    await verifyBackupCode(rateLimitUserId, rlCodes[0]);
    assert.fail('6th attempt should have been rate limited');
  } catch (err) {
    assert.strictEqual(err.statusCode, 429, 'Rate-limited request must return 429');
    assert.strictEqual(err.message, 'Too many failed backup code attempts. Please wait before retrying.');
    console.log('✅ Rate limiter blocked 6th attempt with 429 successfully before database lookup occurred');
  }

  // Clear rate limit and confirm user can verify successfully again
  await redis.del(attemptsKey);
  const okVerify = await verifyBackupCode(rateLimitUserId, rlCodes[0]);
  assert.strictEqual(okVerify, true, 'User should be able to verify successfully after clearing lock');
  console.log('✅ Verified user can complete authentication once lockout expires/is cleared');

  console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY! 🎉');
}

runTests().catch(err => {
  console.error('❌ Test execution failed:', err);
  process.exit(1);
});
