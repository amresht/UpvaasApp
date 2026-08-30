import mysql from 'mysql2/promise';
import { config } from '../config/index.js';

const isTest = process.env.NODE_ENV === 'test';

export const pool = isTest
  ? {
      execute: async () => [[{ '1': 1 }]],
      query: async () => [[]],
      getConnection: async () => ({
        beginTransaction: async () => {},
        commit: async () => {},
        rollback: async () => {},
        release: () => {},
        execute: async () => [[]],
        query: async () => [[]],
      }),
      end: async () => {},
    }
  : mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      connectionLimit: config.db.connectionLimit,
      waitForConnections: true,
      queueLimit: 0,
      connectTimeout: 2000,
    });

export async function query(sql, params) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function queryOne(sql, params) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
