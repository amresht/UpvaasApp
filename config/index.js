import 'dotenv/config';

export const config = {
  isDev: process.env.NODE_ENV !== 'production',
  port: parseInt(process.env.PORT || '3000', 10),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'superaccesssecret',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://:redissecret@localhost:6379',
    password: process.env.REDIS_PASSWORD || 'redissecret',
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'auth_user',
    password: process.env.DB_PASSWORD || 'supersecret',
    database: process.env.DB_DATABASE || 'ios_auth',
    port: parseInt(process.env.DB_PORT || '3306', 10),
  },
  lockout: {
    lockMinutes: parseInt(process.env.LOCKOUT_MINUTES || '30', 10),
    maxFailures: parseInt(process.env.LOCKOUT_MAX_FAILURES || '5', 10),
  },
  otp: {
    expiresMinutes: parseInt(process.env.OTP_EXPIRES_MINUTES || '10', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
  },
  totp: {
    issuer: process.env.TOTP_ISSUER || 'BodyFast',
  },
  encryptionKey: process.env.ENCRYPTION_KEY || 'a_very_secure_default_encryption_key_32_bytes_long!',
};
