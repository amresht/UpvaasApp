// test/safetyGuard.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateTargetNamespace,
  calculateCascadingImpact,
  calculateCacheEvictionImpact,
  evaluateVolumeThreshold,
  executeSafeDeletion,
} from '../src/services/safetyGuard.service.js';

import {
  cleanupExpiredSessions,
  cleanupExpiredOtps,
  performSingleUserReset,
  cleanupSystemConfig,
} from '../src/services/maintenance.service.js';

// Setup Mock DB and Redis for isolated testing
function setupMocks() {
  const auditLogs = [];
  const dbTables = {
    users: [{ id: 101, email: 'user101@example.com' }],
    sessions: [
      { id: 1, user_id: 101, is_active: 0 },
      { id: 2, user_id: 101, is_active: 0 },
      { id: 3, user_id: 102, is_active: 0 },
    ],
    user_sessions: [
      { session_id: 1, user_id: 101 },
      { session_id: 2, user_id: 101 },
    ],
    water_logs: [
      { water_log_id: 1, user_id: 101, amount_ml: 250 },
      { water_log_id: 2, user_id: 101, amount_ml: 500 },
      { water_log_id: 3, user_id: 101, amount_ml: 300 },
    ],
    weight_logs: [
      { weight_log_id: 1, user_id: 101, weight_kg: 70 },
    ],
    fasting_sessions: [
      { session_id: 1, user_id: 101, status: 'completed' },
      { session_id: 2, user_id: 101, status: 'running' },
    ],
    user_subscriptions: [
      { user_subscription_id: 1, user_id: 101 },
    ],
    payment_transactions: [
      { transaction_id: 1, user_subscription_id: 1 },
      { transaction_id: 2, user_subscription_id: 1 },
    ],
    otp_challenges: [
      { id: 1, user_id: 101 },
    ],
    system_config: [
      { key: 'app_name', value: 'UpvaasApp' },
    ],
    auth_audit_log: auditLogs,
  };

  const redisStore = new Map([
    ['rt:hash101_1', { userId: 101 }],
    ['rt:hash101_2', { userId: 101 }],
    ['rt:hash102_1', { userId: 102 }],
    ['otp:value:101:login', 'hash_val'],
    ['otp:attempts:101:login', 2],
    ['system:config:main', 'protected_config_val'],
  ]);

  global.__mockDb = {
    tables: dbTables,
    auditLogs,
    query: async (sql, params = []) => {
      if (sql.includes('INSERT INTO auth_audit_log')) {
        auditLogs.push({ user_id: params[0], event_type: params[1], metadata: JSON.parse(params[2]) });
        return [{ insertId: auditLogs.length }];
      }
      if (sql.includes('DELETE FROM sessions')) {
        const initial = dbTables.sessions.length;
        dbTables.sessions = [];
        return [{ affectedRows: initial }];
      }
      if (sql.includes('DELETE FROM otp_challenges')) {
        const initial = dbTables.otp_challenges.length;
        dbTables.otp_challenges = [];
        return [{ affectedRows: initial }];
      }
      if (sql.includes('DELETE FROM users')) {
        const initial = dbTables.users.length;
        dbTables.users = [];
        return [{ affectedRows: initial }];
      }
      return [{ affectedRows: 0 }];
    },
    queryOne: async (sql, params = []) => {
      if (sql.toLowerCase().includes('from payment_transactions')) {
        // Resolve subquery from user_subscriptions -> user_id
        const userSubIds = dbTables.user_subscriptions
          .filter((s) => params.length === 0 || params.includes(s.user_id) || params.includes(s.user_subscription_id))
          .map((s) => s.user_subscription_id);
        const filtered = dbTables.payment_transactions.filter((pt) => userSubIds.includes(pt.user_subscription_id));
        return { cnt: filtered.length };
      }
      for (const [tableName, rows] of Object.entries(dbTables)) {
        const regex = new RegExp(`\\bfrom\\s+${tableName}\\b`, 'i');
        if (regex.test(sql)) {
          let filtered = rows;
          if (params.length > 0) {
            filtered = rows.filter((r) => params.includes(r.user_id) || params.includes(r.id) || params.includes(r.user_subscription_id));
          }
          return { cnt: filtered.length };
        }
      }
      return { cnt: 0 };
    },
    withTransaction: async (fn) => fn({ execute: async () => {} }),
  };

  global.__mockRedis = {
    store: redisStore,
    rset: async (k, v) => redisStore.set(k, v),
    rget: async (k) => redisStore.get(k) || null,
    rdel: async (...keys) => {
      let count = 0;
      for (const k of keys) {
        if (redisStore.delete(k)) count++;
      }
      return count;
    },
    rincr: async (k) => {
      const curr = (redisStore.get(k) || 0) + 1;
      redisStore.set(k, curr);
      return curr;
    },
    countMatchingKeys: (pattern) => {
      const prefix = pattern.replace('*', '');
      let count = 0;
      for (const key of redisStore.keys()) {
        if (key.startsWith(prefix) || pattern === key) {
          count++;
        }
      }
      return count;
    },
  };
}

test('Criterion 1: Batch deletion in dry-run mode returns candidate count summaries without removing DB rows or cache keys', async () => {
  setupMocks();

  const initialSessionsCount = global.__mockDb.tables.sessions.length;
  const initialRedisSize = global.__mockRedis.store.size;

  const result = await cleanupExpiredSessions({ dryRun: true });

  assert.equal(result.dryRun, true);
  assert.equal(result.allowed, true);
  assert.equal(typeof result.candidateCounts, 'object');
  assert.equal(result.candidateCounts.primaryRecords, 3);
  assert.equal(result.candidateCounts.estimatedCacheKeys, 3);
  assert.equal(result.candidateCounts.totalImpact, 6);

  // Assert database and cache state remain untouched!
  assert.equal(global.__mockDb.tables.sessions.length, initialSessionsCount);
  assert.equal(global.__mockRedis.store.size, initialRedisSize);

  // Assert structured audit log was recorded
  const auditLogs = global.__mockDb.auditLogs;
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].event_type, 'dry_run_simulation');
  assert.equal(auditLogs[0].metadata.dryRun, true);
});

test('Criterion 2: Cascading table removal counts are calculated and included in dry-run simulation previews', async () => {
  setupMocks();

  const impact = await calculateCascadingImpact({
    targetTable: 'users',
    primaryIds: [101],
  });

  assert.equal(impact.primaryRecordCount, 1);
  assert.equal(typeof impact.cascadingRecordCounts, 'object');
  assert.equal(impact.cascadingRecordCounts.user_sessions, 2);
  assert.equal(impact.cascadingRecordCounts.water_logs, 3);
  assert.equal(impact.cascadingRecordCounts.weight_logs, 1);
  assert.equal(impact.cascadingRecordCounts.fasting_sessions, 2);
  assert.equal(impact.cascadingRecordCounts.user_subscriptions, 1);
  assert.equal(impact.cascadingRecordCounts.payment_transactions, 2);
  assert.ok(impact.totalCascadingRecords > 0);
  assert.equal(impact.totalDatabaseImpact, impact.primaryRecordCount + impact.totalCascadingRecords);
});

test('Criterion 3: Deletion request exceeding static volume limit is rejected and records safety breach audit log', async () => {
  setupMocks();

  await assert.rejects(
    async () => {
      await cleanupExpiredSessions({
        dryRun: false,
        maxVolumeLimit: 2, // Total impact is 6 (3 primary + 3 cache), which exceeds 2!
      });
    },
    (err) => {
      assert.equal(err.code, 'VOLUME_LIMIT_EXCEEDED');
      assert.equal(err.statusCode, 422);
      return true;
    }
  );

  // Verify safety breach audit log was recorded
  const auditLogs = global.__mockDb.auditLogs;
  const breachLog = auditLogs.find((l) => l.event_type === 'safety_breach_threshold_exceeded');
  assert.ok(breachLog);
  assert.equal(breachLog.metadata.actionName, 'session_cleanup');
  assert.equal(breachLog.metadata.limit, 2);
});

test('Criterion 4: Targeted user operational tasks complete successfully without triggering volume cap errors', async () => {
  setupMocks();

  const result = await performSingleUserReset({
    targetUserId: 101,
    dryRun: false,
  });

  assert.equal(result.dryRun, false);
  assert.equal(result.isSingleEntity, true);
  assert.equal(result.success, true);

  // Verify single entity operational audit log was recorded
  const auditLogs = global.__mockDb.auditLogs;
  const singleEntityLog = auditLogs.find((l) => l.event_type === 'single_entity_operational_task');
  assert.ok(singleEntityLog);
  assert.equal(singleEntityLog.metadata.isSingleEntity, true);
});

test('Criterion 5: Requests targeting protected path or key namespaces are rejected regardless of user authorization', async () => {
  setupMocks();

  // Test protected table rejection
  await assert.rejects(
    async () => {
      await cleanupSystemConfig({ dryRun: true });
    },
    (err) => {
      assert.equal(err.code, 'PROTECTED_TARGET_REJECTED');
      assert.equal(err.statusCode, 403);
      return true;
    }
  );

  // Test protected Redis namespace rejection
  await assert.rejects(
    async () => {
      validateTargetNamespace({
        dbTables: ['sessions'],
        redisPatterns: ['system:config:*'],
        isSingleEntity: false,
      });
    },
    (err) => {
      assert.equal(err.code, 'PROTECTED_NAMESPACE_REJECTED');
      assert.equal(err.statusCode, 403);
      return true;
    }
  );

  // Verify protected namespace breach audit log was recorded
  const auditLogs = global.__mockDb.auditLogs;
  const breachLog = auditLogs.find((l) => l.event_type === 'safety_breach_protected_namespace');
  assert.ok(breachLog);
  assert.equal(breachLog.metadata.targetTable, 'system_config');
});
