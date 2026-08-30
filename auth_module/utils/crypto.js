import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';

const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey() {
  const keyHex = config.encryptionKey;
  if (Buffer.from(keyHex, 'hex').length === 32) {
    return Buffer.from(keyHex, 'hex');
  }
  return crypto.createHash('sha256').update(keyHex).digest();
}

export function encrypt(plaintext) {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decrypt(encryptedText) {
  const [ivHex, authTagHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const key = getEncryptionKey();
  
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

export function randomOtp(length = 6) {
  const digits = '0123456789';
  let result = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    result += digits[bytes[i] % digits.length];
  }
  return result;
}

export function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function randomToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(hash, password) {
  if (!hash || !password) return false;
  return bcrypt.compare(password, hash);
}
