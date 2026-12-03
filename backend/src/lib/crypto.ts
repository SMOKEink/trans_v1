import { createHash, randomBytes } from 'node:crypto';

// Random secret for cookies / API keys (URL-safe text).
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

// SHA-256 is right for RANDOM secrets (session tokens, API keys, backup codes): they cannot be guessed,
// so a fast hash is enough. Human passwords use bcrypt instead (slow on purpose).
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
