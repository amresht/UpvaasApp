// src/config/index.js
import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  isDev: process.env.NODE_ENV !== 'production',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'default_jwt_access_secret_key_1234567890',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'default_jwt_refresh_secret_key_1234567890',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },
  mariadb: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bodyfast_db',
  },
  lockout: {
    maxFailures: 5,
    lockMinutes: 30,
  },
  otp: {
    expiresMinutes: 10,
    maxAttempts: 5,
  },
  totp: {
    issuer: 'UpvaasApp',
  },
  encryptionKey: process.env.ENCRYPTION_KEY || '12345678901234567890123456789012',
  safetyGuard: {
    maxBatchVolumeLimit: parseInt(process.env.SAFETY_GUARD_MAX_BATCH_LIMIT || '100', 10),
    allowedBatchTables: [
      'user_sessions',
      'sessions',
      'otp_challenges',
      'password_reset_tokens',
      'water_logs',
      'weight_logs',
      'fasting_sessions',
      'auth_audit_log',
    ],
    protectedBatchTables: [
      'users',
      'fasting_plans',
      'fasting_programs',
      'subscription_plans',
      'system_config',
      'system_settings',
    ],
    allowedCacheNamespaces: [
      'otp:attempts:*',
      'otp:value:*',
      'auth:fails:*',
      'jwt:bl:*',
      'rt:*',
      'mfa:pending:*',
      'dev:trusted:*',
    ],
    protectedCacheNamespaces: [
      'system:*',
      'config:*',
      'admin:*',
      'master:*',
    ],
  },
};
