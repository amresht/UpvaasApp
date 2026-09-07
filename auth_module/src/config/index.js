// src/config/index.js
import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  isDev: process.env.NODE_ENV !== 'production',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_32_characters_minimum_length_key',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_32_characters_minimum_length_key',
    accessExpiresIn: '15m',
    refreshExpiresIn: '30d',
  },
  lockout: {
    maxFailures: parseInt(process.env.MAX_LOGIN_FAILURES || '5', 10),
    lockMinutes: parseInt(process.env.LOCKOUT_MINUTES || '30', 10),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bodyfast_db',
  },
  totp: {
    issuer: process.env.TOTP_ISSUER || 'UpvaasApp',
    encryptionKey: process.env.TOTP_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef',
  },
  otp: {
    expiresMinutes: parseInt(process.env.OTP_EXPIRES_MINUTES || '10', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '3', 10),
  },
};
