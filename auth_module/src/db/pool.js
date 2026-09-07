// src/db/pool.js
import mysql from 'mysql2/promise';
import { config } from '../config/index.js';

export const pool = mysql.createPool({
  host: config.mariadb.host,
  port: config.mariadb.port,
  user: config.mariadb.user,
  password: config.mariadb.password,
  database: config.mariadb.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export async function query(sql, params = []) {
  if (global.__mockDb) {
    return global.__mockDb.query(sql, params);
  }
  return pool.execute(sql, params);
}

export async function queryOne(sql, params = []) {
  if (global.__mockDb) {
    return global.__mockDb.queryOne(sql, params);
  }
  const [rows] = await pool.execute(sql, params);
  return rows && rows.length > 0 ? rows[0] : null;
}

export async function withTransaction(fn) {
  if (global.__mockDb) {
    return global.__mockDb.withTransaction(fn);
  }
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    if (conn) await conn.rollback();
    throw err;
  } finally {
    if (conn) conn.release();
  }
}
