import crypto from 'crypto';
import argon2 from 'argon2';
import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';

export async function hashPassword(password) {
  try {
    return await argon2.hash(password, { type: argon2.argon2id });
  } catch {
    return await bcrypt.hash(password, 10);
  }
}

export async function verifyPassword(hash, password) {
  if (!hash || !password) return false;
  if (hash.startsWith('$argon2')) {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }
  if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) {
    try {
      return await bcrypt.compare(password, hash);
    } catch {
      return false;
    }
  }
  return false;
}

export function sha256(data) {
  return crypto.createHash('sha256').update(String(data)).digest('hex');
}

export function randomToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

export function randomOtp(length = 6) {
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += Math.floor(Math.random() * 10);
  }
  return otp;
}

function getEncryptionKey() {
  const rawKey = config.totp.encryptionKey;
  if (Buffer.from(rawKey, 'hex').length === 32) {
    return Buffer.from(rawKey, 'hex');
  }
  return crypto.createHash('sha256').update(rawKey).digest();
}

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decrypt(encryptedData) {
  const parts = encryptedData.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted payload format');
  const [ivHex, authTagHex, encryptedText] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}
