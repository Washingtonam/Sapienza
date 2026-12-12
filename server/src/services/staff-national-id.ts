import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

const algorithm = 'aes-256-gcm';

function encryptionKey(keyHex = env.STAFF_NIN_ENCRYPTION_KEY) {
  if (!keyHex) {
    throw new Error('Staff NIN encryption is not configured. Set STAFF_NIN_ENCRYPTION_KEY before saving NIN data.');
  }
  return Buffer.from(keyHex, 'hex');
}

export function isStaffNinEncryptionConfigured() {
  return Boolean(env.STAFF_NIN_ENCRYPTION_KEY);
}

export function encryptStaffNin(value: string, keyHex?: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(algorithm, encryptionKey(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptStaffNin(value: string, keyHex?: string) {
  const [version, ivText, tagText, ciphertextText] = value.split(':');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText) {
    throw new Error('The saved staff NIN has an unsupported encrypted format');
  }
  const decipher = createDecipheriv(algorithm, encryptionKey(keyHex), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]).toString('utf8');
}
