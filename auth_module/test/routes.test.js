// test/routes.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

global.__mockDb = {
  tables: {
    sessions: [{ id: 1, user_id: 101 }],
    users: [{ id: 101 }],
    auth_audit_log: [],
  },
  auditLogs: [],
  query: async (sql, params) => {
    if (sql.includes('INSERT INTO auth_audit_log')) {
      global.__mockDb.auditLogs.push({ user_id: params[0], event_type: params[1], metadata: JSON.parse(params[2]) });
    }
    return [{ affectedRows: 1 }];
  },
  queryOne: async () => ({ cnt: 1 }),
  withTransaction: async (fn) => fn({ execute: async () => {} }),
};

global.__mockRedis = {
  rset: async () => {},
  rget: async () => null,
  rdel: async () => 0,
  rincr: async () => 1,
  countMatchingKeys: () => 0,
};

import { buildServer } from '../src/server.js';

test('Fastify routes: /maintenance/cleanup in dry-run mode returns preview summary', async () => {
  const app = await buildServer();

  const response = await app.inject({
    method: 'POST',
    url: '/maintenance/cleanup',
    payload: {
      task: 'sessions',
      dry_run: true,
    },
  });

  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.dryRun, true);
  assert.equal(body.allowed, true);
  assert.equal(typeof body.candidateCounts, 'object');
  await app.close();
});

test('Fastify routes: /maintenance/cleanup on protected target returns 403', async () => {
  const app = await buildServer();

  const response = await app.inject({
    method: 'POST',
    url: '/maintenance/cleanup',
    payload: {
      task: 'system_config',
      dry_run: true,
    },
  });

  assert.equal(response.statusCode, 403);
  const body = JSON.parse(response.body);
  assert.equal(body.code, 'PROTECTED_TARGET_REJECTED');
  await app.close();
});

test('Fastify routes: /maintenance/user-reset bypasses volume cap for single user entity', async () => {
  const app = await buildServer();

  const response = await app.inject({
    method: 'POST',
    url: '/maintenance/user-reset',
    payload: {
      target_user_id: 101,
      dry_run: true,
    },
  });

  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.isSingleEntity, true);
  assert.equal(body.dryRun, true);
  await app.close();
});
