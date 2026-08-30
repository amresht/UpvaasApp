import 'dotenv/config';

export const config = {
  env: process.env.NODE_ENV || 'development',
  isDev: (process.env.NODE_ENV || 'development') !== 'production',
  port: parseInt(process.env.PORT || '3000', 10),

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_key_change_in_production_32bytes',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_key_change_in_production_32bytes',
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '30d',
  },

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'auth_user',
    password: process.env.DB_PASSWORD || 'supersecret',
    database: process.env.DB_NAME || 'ios_auth',
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD || 'redissecret',
  },

  totp: {
    issuer: process.env.TOTP_ISSUER || 'UpvaasApp',
    encryptionKey: process.env.TOTP_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  },

  otp: {
    expiresMinutes: parseInt(process.env.OTP_EXPIRES_MINUTES || '10', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
  },

  lockout: {
    maxFailures: parseInt(process.env.LOCKOUT_MAX_FAILURES || '5', 10),
    lockMinutes: parseInt(process.env.LOCKOUT_LOCK_MINUTES || '15', 10),
  },
};
