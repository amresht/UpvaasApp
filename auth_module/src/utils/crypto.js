// src/utils/crypto.js
import crypto from 'crypto';
import { config } from '../config/index.js';

export async function hashPassword(plainText) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plainText, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export async function verifyPassword(hash, plainText) {
  try {
    if (hash.includes(':')) {
      const [salt, key] = hash.split(':');
      const keyBuffer = Buffer.from(key, 'hex');
      const derivedKey = crypto.scryptSync(plainText, salt, 64);
      return crypto.timingSafeEqual(keyBuffer, derivedKey);
    }
    return hash === crypto.createHash('sha256').update(plainText).digest('hex');
  } catch (err) {
    return false;
  }
}

export function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function randomToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

export function randomOtp(length = 6) {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[Math.floor(Math.random() * digits.length)];
  }
  return otp;
}

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const key = Buffer.from(config.encryptionKey, 'utf-8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${tag}:${encrypted}`;
}

export function decrypt(encryptedText) {
  const [ivHex, tagHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const key = Buffer.from(config.encryptionKey, 'utf-8');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}
