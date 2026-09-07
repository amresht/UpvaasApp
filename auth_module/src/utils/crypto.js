// src/utils/crypto.js
import crypto from 'crypto';
import argon2 from 'argon2';
import { config } from '../config/index.js';

export async function hashPassword(password) {
  try {
    return await argon2.hash(password, { type: argon2.argon2id });
  } catch (err) {
    // Fallback if argon2 binding fails in light environment
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt:${salt}:${hash}`;
  }
}

export async function verifyPassword(hash, password) {
  if (!hash || !password) return false;
  if (hash.startsWith('scrypt:')) {
    const [, salt, originalHash] = hash.split(':');
    const computedHash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(originalHash), Buffer.from(computedHash));
  }
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function sha256(text) {
  return crypto.createHash('sha256').update(text || '').digest('hex');
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function randomOtp(length = 6) {
  const digits = '0123456789';
  let otp = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    otp += digits[bytes[i] % 10];
  }
  return otp;
}

const ALGORITHM = 'aes-256-gcm';

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const key = Buffer.from(config.totp.encryptionKey.padEnd(32, '0').slice(0, 32));
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decrypt(encryptedText) {
  const parts = encryptedText.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted format');
  const [ivHex, authTagHex, encryptedData] = parts;
  const key = Buffer.from(config.totp.encryptionKey.padEnd(32, '0').slice(0, 32));
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}
