import 'dotenv/config';

export const config = {
  isDev: process.env.NODE_ENV !== 'production',
  port: Number(process.env.PORT || 3000),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'super_secret_access_token_key_for_dev_environment_32bytes',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'super_secret_refresh_token_key_for_dev_environment_32bytes',
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'rootsecret',
    database: process.env.DB_NAME || 'bodyfast_db',
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },
  otp: {
    expiresMinutes: Number(process.env.OTP_EXPIRES_MINUTES || 10),
    maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
  },
  totp: {
    issuer: process.env.TOTP_ISSUER || 'UpvaasApp',
  },
  lockout: {
    lockMinutes: Number(process.env.LOCKOUT_MINUTES || 30),
    maxFailures: Number(process.env.MAX_LOGIN_FAILURES || 5),
  },
  encryptionKey: process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
};
