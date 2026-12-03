import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { config } from './config';

// Encrypts small secrets (the 2FA secret) with AES-256-GCM before they go in the database.
// GCM = encryption + an authentication tag: if anyone changes a single bit of the stored text,
// decryption FAILS instead of returning garbage.
// Stored format (one string): "v1:<iv>:<tag>:<ciphertext>", each part in base64url.
//   v1  = version, so the algorithm or key can change later without breaking old rows
//   iv  = 12 random bytes, NEW for every encryption (never reuse an iv with the same key)

const VERSION = 'v1';
const key = () => Buffer.from(config.TWO_FACTOR_ENCRYPTION_KEY, 'hex'); // 32 bytes

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url'));
  return [VERSION, ...parts].join(':');
}

// Returns null for anything that is not a valid, untampered value (never throws).
export function decryptSecret(stored: string): string | null {
  try {
    const [version, iv, tag, data] = stored.split(':');
    if (version !== VERSION || !iv || !tag || data === undefined) return null;
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}
