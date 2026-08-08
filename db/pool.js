import mysql from 'mysql2/promise';
import { config } from '../config/index.js';
import crypto from 'crypto';

class MockDb {
  constructor() {
    this.tables = {
      users: [],
      sessions: [],
      password_reset_tokens: [],
      user_devices: [],
      mfa_methods: [],
      mfa_backup_codes: [],
      auth_audit_log: [],
      otp_challenges: [],
    };
    this.nextId = 1;
  }

  async execute(sql, params = []) {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    // 1. SELECT 1
    if (cleanSql.toUpperCase() === 'SELECT 1') {
      return [[{ 1: 1 }]];
    }

    // 2. INSERT INTO users
    if (cleanSql.includes('INSERT INTO users')) {
      const id = this.nextId++;
      const uuid = crypto.randomUUID();
      const [email, password_hash, full_name, phone] = params;
      const user = {
        id,
        uuid,
        email,
        password_hash,
        full_name,
        phone,
        is_active: 1,
        is_locked: 0,
        locked_until: null,
        failed_login_count: 0,
        mfa_enabled: 0,
        last_login_at: null,
        created_at: new Date(),
        deleted_at: null,
      };
      this.tables.users.push(user);
      return [{ insertId: id }];
    }

    // 3. SELECT ... FROM users WHERE email = ?
    if (cleanSql.includes('FROM users WHERE email = ?')) {
      const email = params[0];
      const match = this.tables.users.find(u => u.email === email);
      return [match ? [match] : []];
    }

    // 4. SELECT ... FROM users WHERE id = ?
    if (cleanSql.includes('FROM users WHERE id = ?')) {
      const id = parseInt(params[0], 10);
      const match = this.tables.users.find(u => u.id === id);
      return [match ? [match] : []];
    }

    // 5. UPDATE users SET password_hash = ?
    if (cleanSql.includes('UPDATE users SET password_hash = ?')) {
      const [password_hash, id] = params;
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) u.password_hash = password_hash;
      return [{ affectedRows: 1 }];
    }

    // 6. UPDATE users SET is_locked = 0
    if (cleanSql.includes('UPDATE users SET is_locked = 0')) {
      const id = params[0];
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) {
        u.is_locked = 0;
        u.locked_until = null;
        u.failed_login_count = 0;
      }
      return [{ affectedRows: 1 }];
    }

    // 7. UPDATE users SET failed_login_count = 0
    if (cleanSql.includes('UPDATE users SET failed_login_count = 0')) {
      const id = params[0];
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) {
        u.failed_login_count = 0;
        u.last_login_at = new Date();
      }
      return [{ affectedRows: 1 }];
    }

    // 8. UPDATE users SET failed_login_count = failed_login_count + 1
    if (cleanSql.includes('failed_login_count + 1')) {
      const id = params[0];
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) {
        u.failed_login_count++;
      }
      return [{ affectedRows: 1 }];
    }

    // 9. UPDATE users SET is_locked = 1
    if (cleanSql.includes('UPDATE users SET is_locked = 1')) {
      const [minutes, id] = params;
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) {
        u.is_locked = 1;
        u.locked_until = new Date(Date.now() + minutes * 60000);
      }
      return [{ affectedRows: 1 }];
    }

    // 10. UPDATE users SET mfa_enabled = 1
    if (cleanSql.includes('UPDATE users SET mfa_enabled = 1')) {
      const id = params[0];
      const u = this.tables.users.find(x => x.id === parseInt(id, 10));
      if (u) u.mfa_enabled = 1;
      return [{ affectedRows: 1 }];
    }

    // 11. INSERT INTO sessions
    if (cleanSql.includes('INSERT INTO sessions')) {
      const id = this.nextId++;
      const [user_id, device_id, refresh_token_hash, mfa_verified, mfa_method_id] = params;
      const session = {
        id,
        user_id: parseInt(user_id, 10),
        device_id,
        refresh_token_hash,
        mfa_verified: parseInt(mfa_verified, 10),
        mfa_method_id,
        expires_at: new Date(Date.now() + 30 * 24 * 3600000),
        is_active: 1,
        created_at: new Date(),
      };
      this.tables.sessions.push(session);
      return [{ insertId: id }];
    }

    // 12. SELECT ... FROM sessions
    if (cleanSql.includes('FROM sessions s JOIN users u')) {
      const hash = params[0];
      const session = this.tables.sessions.find(s => s.refresh_token_hash === hash && s.is_active === 1);
      if (session) {
        const user = this.tables.users.find(u => u.id === session.user_id);
        return [[{
          ...session,
          uuid: user?.uuid,
          email: user?.email,
        }]];
      }
      return [[]];
    }

    // 13. UPDATE sessions SET is_active = 0
    if (cleanSql.includes('UPDATE sessions SET is_active = 0')) {
      if (cleanSql.includes('WHERE id = ?')) {
        const id = params[0];
        const s = this.tables.sessions.find(x => x.id === parseInt(id, 10));
        if (s) s.is_active = 0;
      } else if (cleanSql.includes('WHERE refresh_token_hash = ? AND user_id = ?')) {
        const [hash, user_id] = params;
        const s = this.tables.sessions.find(x => x.refresh_token_hash === hash && x.user_id === parseInt(user_id, 10));
        if (s) s.is_active = 0;
      } else if (cleanSql.includes('WHERE user_id = ?')) {
        const user_id = params[0];
        this.tables.sessions.forEach(s => {
          if (s.user_id === parseInt(user_id, 10)) s.is_active = 0;
        });
      }
      return [{ affectedRows: 1 }];
    }

    // 14. INSERT INTO mfa_methods / ON DUPLICATE KEY UPDATE
    if (cleanSql.includes('INSERT INTO mfa_methods')) {
      const [user_id, method_type, totp_secret, friendly_name] = params;
      const existing = this.tables.mfa_methods.find(m => m.user_id === parseInt(user_id, 10) && m.method_type === method_type);
      if (existing) {
        existing.totp_secret = totp_secret;
        existing.is_verified = 0;
        existing.updated_at = new Date();
      } else {
        const id = this.nextId++;
        this.tables.mfa_methods.push({
          id,
          user_id: parseInt(user_id, 10),
          method_type,
          totp_secret,
          friendly_name: friendly_name || 'Authenticator App',
          is_verified: 0,
          is_primary: 0,
          created_at: new Date(),
          updated_at: new Date(),
        });
      }
      return [{ affectedRows: 1 }];
    }

    // 15. SELECT ... FROM mfa_methods WHERE user_id = ?
    if (cleanSql.includes('FROM mfa_methods')) {
      const user_id = params[0];
      const matches = this.tables.mfa_methods.filter(m => m.user_id === parseInt(user_id, 10));
      return [matches];
    }

    // 16. UPDATE mfa_methods SET is_verified = 1
    if (cleanSql.includes('UPDATE mfa_methods SET is_verified = 1')) {
      const id = params[0];
      const m = this.tables.mfa_methods.find(x => x.id === parseInt(id, 10));
      if (m) {
        m.is_verified = 1;
        m.last_used_at = new Date();
      }
      return [{ affectedRows: 1 }];
    }

    // 17. DELETE FROM mfa_methods
    if (cleanSql.includes('DELETE FROM mfa_methods')) {
      const user_id = params[0];
      this.tables.mfa_methods = this.tables.mfa_methods.filter(m => m.user_id !== parseInt(user_id, 10));
      return [{ affectedRows: 1 }];
    }

    // 18. INSERT INTO password_reset_tokens
    if (cleanSql.includes('INSERT INTO password_reset_tokens')) {
      const id = this.nextId++;
      const [user_id, token_hash] = params;
      this.tables.password_reset_tokens.push({
        id,
        user_id: parseInt(user_id, 10),
        token_hash,
        is_used: 0,
        expires_at: new Date(Date.now() + 30 * 60 * 1000),
        created_at: new Date(),
      });
      return [{ insertId: id }];
    }

    // 19. SELECT ... FROM password_reset_tokens
    if (cleanSql.includes('FROM password_reset_tokens')) {
      const hash = params[0];
      const match = this.tables.password_reset_tokens.find(t => t.token_hash === hash && t.is_used === 0 && t.expires_at > new Date());
      return [match ? [match] : []];
    }

    // 20. UPDATE password_reset_tokens SET is_used = 1
    if (cleanSql.includes('UPDATE password_reset_tokens SET is_used = 1')) {
      const hash = params[0];
      const match = this.tables.password_reset_tokens.find(t => t.token_hash === hash);
      if (match) match.is_used = 1;
      return [{ affectedRows: 1 }];
    }

    // 21. INSERT INTO user_devices
    if (cleanSql.includes('INSERT INTO user_devices')) {
      const [user_id, device_id, device_name, model, os_version, app_version] = params;
      const existing = this.tables.user_devices.find(d => d.user_id === parseInt(user_id, 10) && d.device_id === device_id);
      if (existing) {
        if (device_name !== undefined) existing.device_name = device_name;
        if (model !== undefined) existing.model = model;
        if (os_version !== undefined) existing.os_version = os_version;
        if (app_version !== undefined) existing.app_version = app_version;
        existing.last_seen_at = new Date();
      } else {
        const id = this.nextId++;
        this.tables.user_devices.push({
          id,
          user_id: parseInt(user_id, 10),
          device_id,
          device_name,
          model,
          os_version,
          app_version,
          is_trusted: 0,
          last_seen_at: new Date(),
          created_at: new Date(),
        });
      }
      return [{ affectedRows: 1 }];
    }

    // 22. SELECT ... FROM user_devices
    if (cleanSql.includes('FROM user_devices')) {
      const user_id = params[0];
      const matches = this.tables.user_devices.filter(d => d.user_id === parseInt(user_id, 10));
      return [matches];
    }

    // 23. UPDATE user_devices SET is_trusted = 1
    if (cleanSql.includes('UPDATE user_devices SET is_trusted = 1')) {
      const [user_id, device_id] = params;
      const d = this.tables.user_devices.find(x => x.user_id === parseInt(user_id, 10) && x.device_id === device_id);
      if (d) d.is_trusted = 1;
      return [{ affectedRows: 1 }];
    }

    // 24. DELETE FROM mfa_backup_codes
    if (cleanSql.includes('DELETE FROM mfa_backup_codes')) {
      if (cleanSql.includes('lookup_hash IS NULL')) {
        const user_id = params[0];
        const onlyUnused = cleanSql.includes('used_at IS NULL');
        this.tables.mfa_backup_codes = this.tables.mfa_backup_codes.filter(b => {
          const isMatch = b.user_id === parseInt(user_id, 10) && b.lookup_hash === null;
          if (isMatch) {
            if (onlyUnused) {
              return b.used_at !== null; // Keep if it is used (not null), delete if it is not used (null)
            }
            return false; // delete all
          }
          return true; // keep
        });
      } else {
        const user_id = params[0];
        this.tables.mfa_backup_codes = this.tables.mfa_backup_codes.filter(b => b.user_id !== parseInt(user_id, 10));
      }
      return [{ affectedRows: 1 }];
    }

    // 24b. INSERT INTO mfa_backup_codes
    if (cleanSql.includes('INSERT INTO mfa_backup_codes')) {
      const id = this.nextId++;
      if (params.length === 3) {
        const [user_id, code_hash, lookup_hash] = params;
        this.tables.mfa_backup_codes.push({
          id,
          user_id: parseInt(user_id, 10),
          code_hash,
          lookup_hash: lookup_hash || null,
          used_at: null,
          created_at: new Date(),
        });
      } else {
        const [user_id, code_hash] = params;
        this.tables.mfa_backup_codes.push({
          id,
          user_id: parseInt(user_id, 10),
          code_hash,
          lookup_hash: null,
          used_at: null,
          created_at: new Date(),
        });
      }
      return [{ insertId: id }];
    }

    // 25. SELECT ... FROM mfa_backup_codes
    if (cleanSql.includes('FROM mfa_backup_codes')) {
      if (cleanSql.includes('lookup_hash = ?')) {
        const [user_id, lookup_hash] = params;
        const matches = this.tables.mfa_backup_codes.filter(b => 
          b.user_id === parseInt(user_id, 10) && 
          b.used_at === null && 
          b.lookup_hash === lookup_hash
        );
        return [matches];
      } else if (cleanSql.includes('lookup_hash IS NULL')) {
        const [user_id] = params;
        const matches = this.tables.mfa_backup_codes.filter(b => 
          b.user_id === parseInt(user_id, 10) && 
          b.used_at === null && 
          b.lookup_hash === null
        );
        return [matches];
      } else {
        const user_id = params[0];
        const matches = this.tables.mfa_backup_codes.filter(b => b.user_id === parseInt(user_id, 10) && b.used_at === null);
        return [matches];
      }
    }

    // 26. UPDATE mfa_backup_codes SET used_at = NOW()
    if (cleanSql.includes('UPDATE mfa_backup_codes SET used_at = NOW()')) {
      if (cleanSql.includes('lookup_hash IS NULL')) {
        const [user_id] = params;
        this.tables.mfa_backup_codes.forEach(b => {
          if (b.user_id === parseInt(user_id, 10) && b.lookup_hash === null) {
            b.used_at = new Date();
          }
        });
      } else {
        const id = params[0];
        const match = this.tables.mfa_backup_codes.find(b => b.id === parseInt(id, 10));
        if (match) match.used_at = new Date();
      }
      return [{ affectedRows: 1 }];
    }

    // 27. INSERT INTO auth_audit_log
    if (cleanSql.includes('INSERT INTO auth_audit_log')) {
      const id = this.nextId++;
      const [user_id, event_type, metadata] = params;
      this.tables.auth_audit_log.push({
        id,
        user_id: parseInt(user_id, 10),
        event_type,
        metadata,
        created_at: new Date(),
      });
      return [{ insertId: id }];
    }

    // 28. INSERT INTO otp_challenges
    if (cleanSql.includes('INSERT INTO otp_challenges')) {
      const id = this.nextId++;
      const [user_id, otp_hash, purpose, destination, seconds] = params;
      this.tables.otp_challenges.push({
        id,
        user_id: parseInt(user_id, 10),
        otp_hash,
        purpose,
        destination,
        expires_at: new Date(Date.now() + (seconds || 600) * 1000),
        created_at: new Date(),
      });
      return [{ insertId: id }];
    }

    console.log('[MockDb] Unhandled query:', cleanSql, params);
    return [[]];
  }

  async getConnection() {
    return {
      execute: this.execute.bind(this),
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
    };
  }

  async end() {
    return true;
  }
}

// Try using real MariaDB pool, fallback to MockDb if offline/unavailable
let realPool;
try {
  realPool = mysql.createPool({
    host: config.db.host,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    port: config.db.port,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 1000,
  });
} catch (e) {
  realPool = null;
}

const mockDb = new MockDb();
let useReal = false;

// Attempt database connection helper
export async function initDb() {
  if (!realPool) {
    useReal = false;
    return;
  }
  try {
    const conn = await realPool.getConnection();
    await conn.execute('SELECT 1');
    conn.release();
    useReal = true;
    console.log('[MariaDB] Connected to real database server');
  } catch (err) {
    useReal = false;
    console.warn('[MariaDB] Connection failed, falling back to in-memory database');
  }
}

export const pool = new Proxy({}, {
  get(target, prop) {
    if (prop === 'isMock') return !useReal;
    const active = useReal ? realPool : mockDb;
    return typeof active[prop] === 'function' ? active[prop].bind(active) : active[prop];
  }
});

export async function query(sql, params) {
  return pool.execute(sql, params);
}

export async function queryOne(sql, params) {
  const [rows] = await pool.execute(sql, params);
  return rows && rows.length > 0 ? rows[0] : null;
}

export async function withTransaction(callback) {
  const connection = await pool.getConnection();
  if (useReal) await connection.beginTransaction();
  try {
    const result = await callback(connection);
    if (useReal) await connection.commit();
    return result;
  } catch (err) {
    if (useReal) await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}
