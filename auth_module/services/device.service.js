import { query, queryOne } from '../db/pool.js';
import { RedisKeys, rset, rdel } from '../db/redis.js';

export async function getUserDevices(userId) {
  const rows = await query(
    `SELECT id, device_id, device_name, model, os_version, app_version, is_trusted, trusted_at, last_seen_at, created_at
     FROM user_devices WHERE user_id = ?
     ORDER BY last_seen_at DESC`,
    [userId]
  );
  return rows.map(r => ({
    ...r,
    is_trusted: !!r.is_trusted,
  }));
}

export async function registerDevice(userId, dto) {
  await query(
    `INSERT INTO user_devices
       (user_id, device_id, device_name, model, os_version, app_version, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
       device_name  = COALESCE(VALUES(device_name), device_name),
       model        = COALESCE(VALUES(model),       model),
       os_version   = COALESCE(VALUES(os_version),  os_version),
       app_version  = COALESCE(VALUES(app_version), app_version),
       last_seen_at = NOW()`,
    [
      userId,
      dto.device_id,
      dto.device_name ?? null,
      dto.model       ?? null,
      dto.os_version  ?? null,
      dto.app_version ?? null,
    ]
  );
  return { success: true, device_id: dto.device_id };
}

export async function trustDevice(userId, deviceId) {
  const result = await query(
    `UPDATE user_devices SET is_trusted = 1, trusted_at = NOW()
     WHERE user_id = ? AND device_id = ?`,
    [userId, deviceId]
  );
  if (result.affectedRows === 0) {
    throw Object.assign(new Error('Device not found'), { statusCode: 404 });
  }
  await rset(RedisKeys.trustedDevice(userId, deviceId), true, 30 * 24 * 3600);
  return { success: true };
}

export async function removeDevice(userId, deviceId) {
  const result = await query(
    `DELETE FROM user_devices WHERE user_id = ? AND device_id = ?`,
    [userId, deviceId]
  );
  if (result.affectedRows === 0) {
    throw Object.assign(new Error('Device not found'), { statusCode: 404 });
  }
  await rdel(RedisKeys.trustedDevice(userId, deviceId));
  return { success: true };
}
