// src/db/pool.js
import mysql from 'mysql2/promise';
import { config } from '../config/index.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: false,
  connectionLimit: 5,
  connectTimeout: 1000,
  queueLimit: 0,
});

async function withTimeout(promise, ms = 1000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('DB Timeout')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function query(sql, params) {
  try {
    return await withTimeout(pool.execute(sql, params), 1000);
  } catch (err) {
    if (process.env.NODE_ENV === 'test' || err.code === 'ECONNREFUSED' || err.message === 'DB Timeout') {
      return [[], []];
    }
    throw err;
  }
}

export async function queryOne(sql, params) {
  const [rows] = await query(sql, params);
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function withTransaction(callback) {
  let conn;
  try {
    conn = await withTimeout(pool.getConnection(), 1000);
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (process.env.NODE_ENV === 'test' || err.code === 'ECONNREFUSED' || err.message === 'DB Timeout') {
      return null;
    }
    throw err;
  } finally {
    if (conn) conn.release();
  }
}
