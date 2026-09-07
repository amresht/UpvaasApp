// src/services/safetyGuard.service.js
import { config } from '../config/index.js';
import { query, queryOne } from '../db/pool.js';
import { redis } from '../db/redis.js';
import { audit } from './auth.service.js';

/**
 * Foreign key relationship graph for calculating cascading database impact.
 * Maps primary tables to dependent tables and foreign key column names.
 */
const CASCADING_RELATIONS = {
  users: [
    { table: 'user_sessions', foreignKey: 'user_id' },
    { table: 'sessions', foreignKey: 'user_id' },
    { table: 'user_goals', foreignKey: 'user_id' },
    { table: 'user_program_enrollments', foreignKey: 'user_id' },
    { table: 'user_plan_preferences', foreignKey: 'user_id' },
    { table: 'fasting_sessions', foreignKey: 'user_id' },
    { table: 'weight_logs', foreignKey: 'user_id' },
    { table: 'water_logs', foreignKey: 'user_id' },
    { table: 'user_subscriptions', foreignKey: 'user_id' },
    {
      table: 'payment_transactions',
      foreignKey: 'user_subscription_id',
      viaTable: 'user_subscriptions',
      viaForeignKey: 'user_id',
    },
    { table: 'mfa_methods', foreignKey: 'user_id' },
    { table: 'mfa_backup_codes', foreignKey: 'user_id' },
    { table: 'otp_challenges', foreignKey: 'user_id' },
    { table: 'password_reset_tokens', foreignKey: 'user_id' },
  ],
  fasting_programs: [
    { table: 'program_days', foreignKey: 'program_id' },
    { table: 'user_program_enrollments', foreignKey: 'program_id' },
  ],
  fasting_plans: [
    { table: 'program_days', foreignKey: 'plan_id' },
    { table: 'user_plan_preferences', foreignKey: 'preferred_plan_id' },
    { table: 'fasting_sessions', foreignKey: 'plan_id' },
  ],
  user_subscriptions: [
    { table: 'payment_transactions', foreignKey: 'user_subscription_id' },
  ],
};

/**
 * Requirement 1 & 4: Validate target database tables and Redis key namespaces.
 */
export function validateTargetNamespace({
  dbTables = [],
  redisPatterns = [],
  isSingleEntity = false,
}) {
  const {
    allowedBatchTables,
    protectedBatchTables,
    allowedCacheNamespaces,
    protectedCacheNamespaces,
  } = config.safetyGuard;

  // 1. Check DB Tables
  for (const table of dbTables) {
    if (protectedBatchTables.includes(table) && !isSingleEntity) {
      const err = Object.assign(
        new Error(`Target path/table '${table}' is protected from batch operations`),
        { statusCode: 403, code: 'PROTECTED_TARGET_REJECTED', table }
      );
      throw err;
    }

    if (
      !isSingleEntity &&
      !allowedBatchTables.includes(table) &&
      !protectedBatchTables.includes(table)
    ) {
      const err = Object.assign(
        new Error(`Target table '${table}' is not in the allowed batch whitelist`),
        { statusCode: 403, code: 'UNALLOWED_TARGET_REJECTED', table }
      );
      throw err;
    }
  }

  // 2. Check Redis Patterns
  for (const pattern of redisPatterns) {
    const isProtected = protectedCacheNamespaces.some((p) => {
      const prefix = p.replace('*', '');
      return pattern.startsWith(prefix) || p === pattern;
    });

    if (isProtected) {
      const err = Object.assign(
        new Error(`Target cache namespace '${pattern}' is a protected system namespace`),
        { statusCode: 403, code: 'PROTECTED_NAMESPACE_REJECTED', pattern }
      );
      throw err;
    }

    const isAllowed = allowedCacheNamespaces.some((a) => {
      const prefix = a.replace('*', '');
      return pattern.startsWith(prefix) || a === pattern;
    });

    if (!isAllowed && !isSingleEntity) {
      const err = Object.assign(
        new Error(`Target cache namespace '${pattern}' is not whitelisted`),
        { statusCode: 403, code: 'UNALLOWED_NAMESPACE_REJECTED', pattern }
      );
      throw err;
    }
  }

  return true;
}

/**
 * Requirement 2: Calculate total deletion impact estimates including cascading dependencies.
 */
export async function calculateCascadingImpact({
  targetTable,
  primaryIds = [],
  whereClause = '',
  params = [],
}) {
  let primaryRecordCount = 0;

  if (primaryIds.length > 0) {
    primaryRecordCount = primaryIds.length;
  } else if (whereClause) {
    try {
      const sql = `SELECT COUNT(*) AS cnt FROM ${targetTable} WHERE ${whereClause}`;
      const res = await queryOne(sql, params);
      primaryRecordCount = res ? Number(res.cnt) : 0;
    } catch {
      primaryRecordCount = 0;
    }
  } else {
    try {
      const sql = `SELECT COUNT(*) AS cnt FROM ${targetTable}`;
      const res = await queryOne(sql, params);
      primaryRecordCount = res ? Number(res.cnt) : 0;
    } catch {
      primaryRecordCount = 0;
    }
  }

  const cascadingRecordCounts = {};
  let totalCascadingRecords = 0;

  const relations = CASCADING_RELATIONS[targetTable] || [];

  for (const rel of relations) {
    let cnt = 0;
    try {
      if (primaryIds.length > 0) {
        const placeholders = primaryIds.map(() => '?').join(',');
        if (rel.viaTable) {
          const sql = `SELECT COUNT(*) AS cnt FROM ${rel.table} WHERE ${rel.foreignKey} IN (SELECT ${rel.foreignKey} FROM ${rel.viaTable} WHERE ${rel.viaForeignKey} IN (${placeholders}))`;
          const res = await queryOne(sql, primaryIds);
          cnt = res ? Number(res.cnt) : 0;
        } else {
          const sql = `SELECT COUNT(*) AS cnt FROM ${rel.table} WHERE ${rel.foreignKey} IN (${placeholders})`;
          const res = await queryOne(sql, primaryIds);
          cnt = res ? Number(res.cnt) : 0;
        }
      } else if (whereClause) {
        if (rel.viaTable) {
          const sql = `SELECT COUNT(*) AS cnt FROM ${rel.table} WHERE ${rel.foreignKey} IN (SELECT ${rel.foreignKey} FROM ${rel.viaTable} WHERE ${rel.viaForeignKey} IN (SELECT user_id FROM ${targetTable} WHERE ${whereClause}))`;
          const res = await queryOne(sql, params);
          cnt = res ? Number(res.cnt) : 0;
        } else {
          const sql = `SELECT COUNT(*) AS cnt FROM ${rel.table} WHERE ${rel.foreignKey} IN (SELECT user_id FROM ${targetTable} WHERE ${whereClause})`;
          const res = await queryOne(sql, params);
          cnt = res ? Number(res.cnt) : 0;
        }
      }
    } catch {
      cnt = 0;
    }

    cascadingRecordCounts[rel.table] = cnt;
    totalCascadingRecords += cnt;
  }

  const totalDatabaseImpact = primaryRecordCount + totalCascadingRecords;

  return {
    primaryRecordCount,
    cascadingRecordCounts,
    totalCascadingRecords,
    totalDatabaseImpact,
  };
}

/**
 * Requirement 2: Calculate Redis cache key eviction estimates.
 */
export async function calculateCacheEvictionImpact({ redisPatterns = [] }) {
  let estimatedCacheKeys = 0;

  for (const pattern of redisPatterns) {
    if (global.__mockRedis) {
      estimatedCacheKeys += global.__mockRedis.countMatchingKeys(pattern);
      continue;
    }

    try {
      let cursor = '0';
      let keysCount = 0;
      do {
        const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        keysCount += keys.length;
      } while (cursor !== '0');
      estimatedCacheKeys += keysCount;
    } catch {
      estimatedCacheKeys += 0;
    }
  }

  return estimatedCacheKeys;
}

/**
 * Requirement 3 & 5: Evaluate static volume limit threshold with single-entity bypass.
 */
export function evaluateVolumeThreshold({
  totalImpact,
  isSingleEntity = false,
  maxVolumeLimit,
}) {
  const limit = maxVolumeLimit || config.safetyGuard.maxBatchVolumeLimit;

  if (isSingleEntity) {
    return {
      passed: true,
      bypassed: true,
      reason: 'single_entity_workflow_bypass',
      limit,
      totalImpact,
    };
  }

  if (totalImpact > limit) {
    const err = Object.assign(
      new Error(`Batch deletion total impact (${totalImpact}) exceeds allowable threshold (${limit})`),
      {
        statusCode: 422,
        code: 'VOLUME_LIMIT_EXCEEDED',
        totalImpact,
        limit,
      }
    );
    throw err;
  }

  return {
    passed: true,
    bypassed: false,
    limit,
    totalImpact,
  };
}

/**
 * Main entry point: Pre-flight preview simulation or safe execution.
 */
export async function executeSafeDeletion({
  actionName = 'batch_cleanup',
  targetTable,
  primaryIds = [],
  whereClause = '',
  params = [],
  dbTables = [],
  redisPatterns = [],
  isSingleEntity = false,
  dryRun = false,
  userId = null,
  maxVolumeLimit,
  deleteCallback = null,
}) {
  const allTablesToValidate = Array.from(
    new Set([targetTable, ...dbTables].filter(Boolean))
  );

  // Step 1: Whitelist and Protected Namespace Validation
  try {
    validateTargetNamespace({
      dbTables: allTablesToValidate,
      redisPatterns,
      isSingleEntity,
    });
  } catch (err) {
    await audit(userId || 0, 'safety_breach_protected_namespace', {
      actionName,
      targetTable,
      dbTables: allTablesToValidate,
      redisPatterns,
      error: err.message,
      code: err.code,
    });
    throw err;
  }

  // Step 2: Non-mutating impact calculations
  const dbImpact = targetTable
    ? await calculateCascadingImpact({
        targetTable,
        primaryIds,
        whereClause,
        params,
      })
    : {
        primaryRecordCount: 0,
        cascadingRecordCounts: {},
        totalCascadingRecords: 0,
        totalDatabaseImpact: 0,
      };

  const cacheImpact = await calculateCacheEvictionImpact({ redisPatterns });
  const totalImpact = dbImpact.totalDatabaseImpact + cacheImpact;

  // Step 3: Volume Threshold Check
  try {
    evaluateVolumeThreshold({
      totalImpact,
      isSingleEntity,
      maxVolumeLimit,
    });
  } catch (err) {
    await audit(userId || 0, 'safety_breach_threshold_exceeded', {
      actionName,
      targetTable,
      totalImpact,
      primaryRecordCount: dbImpact.primaryRecordCount,
      cascadingRecordCounts: dbImpact.cascadingRecordCounts,
      cacheImpact,
      limit: err.limit,
      isSingleEntity,
      error: err.message,
    });
    throw err;
  }

  // Step 4: Dry-Run Preview Mode
  if (dryRun) {
    const previewSummary = {
      dryRun: true,
      allowed: true,
      actionName,
      targetTable,
      isSingleEntity,
      candidateCounts: {
        primaryRecords: dbImpact.primaryRecordCount,
        cascadingRecords: dbImpact.cascadingRecordCounts,
        totalDatabaseRecords: dbImpact.totalDatabaseImpact,
        estimatedCacheKeys: cacheImpact,
        totalImpact,
      },
      message: 'Pre-flight dry-run completed successfully. No state was mutated.',
    };

    await audit(userId || 0, 'dry_run_simulation', previewSummary);

    return previewSummary;
  }

  // Step 5: Actual Execution (if dryRun is false)
  let executionResult = null;
  if (deleteCallback) {
    executionResult = await deleteCallback();
  }

  const auditEventType = isSingleEntity
    ? 'single_entity_operational_task'
    : 'batch_deletion_completed';

  await audit(userId || 0, auditEventType, {
    actionName,
    targetTable,
    isSingleEntity,
    totalImpact,
    primaryRecordCount: dbImpact.primaryRecordCount,
    cascadingRecordCounts: dbImpact.cascadingRecordCounts,
    cacheImpact,
    executionResult,
  });

  return {
    dryRun: false,
    success: true,
    actionName,
    targetTable,
    isSingleEntity,
    removedCounts: {
      primaryRecords: dbImpact.primaryRecordCount,
      cascadingRecords: dbImpact.cascadingRecordCounts,
      totalDatabaseRecords: dbImpact.totalDatabaseImpact,
      estimatedCacheKeys: cacheImpact,
      totalImpact,
    },
    result: executionResult,
  };
}
