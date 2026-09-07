// src/services/maintenance.service.js
import { query } from '../db/pool.js';
import { rdel } from '../db/redis.js';
import { executeSafeDeletion } from './safetyGuard.service.js';

/**
 * Maintenance Task: Cleanup expired user sessions
 */
export async function cleanupExpiredSessions({ dryRun = true, userId = null, maxVolumeLimit } = {}) {
  return executeSafeDeletion({
    actionName: 'session_cleanup',
    targetTable: 'sessions',
    whereClause: 'expires_at < NOW() OR is_active = 0',
    redisPatterns: ['rt:*'],
    isSingleEntity: false,
    dryRun,
    userId,
    maxVolumeLimit,
    deleteCallback: async () => {
      const [res] = await query('DELETE FROM sessions WHERE expires_at < NOW() OR is_active = 0');
      return { affectedRows: res?.affectedRows ?? 0 };
    },
  });
}

/**
 * Maintenance Task: Cleanup expired OTP challenges
 */
export async function cleanupExpiredOtps({ dryRun = true, userId = null, maxVolumeLimit } = {}) {
  return executeSafeDeletion({
    actionName: 'otp_cleanup',
    targetTable: 'otp_challenges',
    whereClause: 'expires_at < NOW()',
    redisPatterns: ['otp:value:*', 'otp:attempts:*'],
    isSingleEntity: false,
    dryRun,
    userId,
    maxVolumeLimit,
    deleteCallback: async () => {
      const [res] = await query('DELETE FROM otp_challenges WHERE expires_at < NOW()');
      return { affectedRows: res?.affectedRows ?? 0 };
    },
  });
}

/**
 * Targeted Operational Task: Single User Account Reset / Deletion
 */
export async function performSingleUserReset({ targetUserId, dryRun = false, operatorUserId = null } = {}) {
  return executeSafeDeletion({
    actionName: 'single_user_reset',
    targetTable: 'users',
    primaryIds: [targetUserId],
    redisPatterns: [`rt:*`, `auth:fails:${targetUserId}`, `dev:trusted:${targetUserId}:*`],
    isSingleEntity: true,
    dryRun,
    userId: operatorUserId,
    deleteCallback: async () => {
      const [res] = await query('DELETE FROM users WHERE id = ? OR user_id = ?', [targetUserId, targetUserId]);
      return { affectedRows: res?.affectedRows ?? 0 };
    },
  });
}

/**
 * Task targeting protected configuration (for testing or administrative safety enforcement)
 */
export async function cleanupSystemConfig({ dryRun = true, userId = null } = {}) {
  return executeSafeDeletion({
    actionName: 'system_config_purge',
    targetTable: 'system_config',
    redisPatterns: ['system:*'],
    isSingleEntity: false,
    dryRun,
    userId,
  });
}
