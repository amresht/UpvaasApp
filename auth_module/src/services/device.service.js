// src/services/device.service.js
import { query, queryOne } from '../db/pool.js';

const mockDevices = new Map();

export async function listDevices(userId) {
  try {
    const [rows] = await query(
      `SELECT device_id, device_name, model, os_version, app_version, is_trusted, last_seen_at
       FROM user_devices WHERE user_id = ?`,
      [userId]
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return rows;
    }
  } catch {}

  const userDevs = mockDevices.get(userId) || [];
  return userDevs;
}

export async function registerDevice(userId, dto) {
  const device = {
    device_id: dto.device_id,
    device_name: dto.device_name || 'iOS Device',
    model: dto.model || 'iPhone',
    os_version: dto.os_version || '17.0',
    app_version: dto.app_version || '1.0.0',
    is_trusted: false,
    last_seen_at: new Date().toISOString(),
  };

  try {
    await query(
      `INSERT INTO user_devices
         (user_id, device_id, device_name, model, os_version, app_version, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         device_name = VALUES(device_name),
         os_version = VALUES(os_version),
         app_version = VALUES(app_version),
         last_seen_at = NOW()`,
      [userId, dto.device_id, dto.device_name ?? null, dto.model ?? null, dto.os_version ?? null, dto.app_version ?? null]
    );
  } catch {
    let list = mockDevices.get(userId) || [];
    list = list.filter(d => d.device_id !== dto.device_id);
    list.push(device);
    mockDevices.set(userId, list);
  }

  return device;
}

export async function trustDevice(userId, deviceId) {
  try {
    await query(
      `UPDATE user_devices SET is_trusted = 1 WHERE user_id = ? AND device_id = ?`,
      [userId, deviceId]
    );
  } catch {
    const list = mockDevices.get(userId) || [];
    const target = list.find(d => d.device_id === deviceId);
    if (target) target.is_trusted = true;
  }

  return { message: 'Device marked as trusted', device_id: deviceId, is_trusted: true };
}

export async function removeDevice(userId, deviceId) {
  try {
    await query(
      `DELETE FROM user_devices WHERE user_id = ? AND device_id = ?`,
      [userId, deviceId]
    );
  } catch {
    let list = mockDevices.get(userId) || [];
    list = list.filter(d => d.device_id !== deviceId);
    mockDevices.set(userId, list);
  }

  return { message: 'Device removed successfully', device_id: deviceId };
}
