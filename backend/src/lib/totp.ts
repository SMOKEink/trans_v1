import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// TOTP (RFC 6238) written by hand on top of HOTP (RFC 4226). Only node:crypto's HMAC is used.
// Compatible with Google Authenticator, Aegis, 1Password: SHA-1, 6 digits, 30 seconds.
//
// Idea: the server and the phone share a secret. Both compute
//   code = truncate(HMAC-SHA1(secret, step))   where step = floor(unixSeconds / 30)
// and compare. Nothing secret travels at login time except the 6 digits, valid ~30 s.

export const TOTP_PERIOD = 30; // seconds
export const TOTP_DIGITS = 6;
export const TOTP_WINDOW = 1; // accept the previous and the next step too (clock drift)
const SECRET_BYTES = 20; // 160 bits, the size RFC 4226 recommends for SHA-1

// ---------- base32 (RFC 4648, no padding): the text format authenticator apps expect ----------

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// Returns null when the text is not valid base32. Spaces and case are ignored (users copy keys).
export function base32Decode(text: string): Buffer | null {
  const clean = text.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// ---------- HOTP / TOTP ----------

// RFC 4226: HMAC the 8-byte counter, take 4 bytes at an offset given by the last nibble
// ("dynamic truncation"), drop the top bit, keep the last `digits` decimal digits.
export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secret).update(message).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    (hmac[offset + 1]! << 16) |
    (hmac[offset + 2]! << 8) |
    hmac[offset + 3]!;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

// The time step of a moment: how many 30 s periods since 1970.
export const timeStep = (timeMs: number) => Math.floor(timeMs / 1000 / TOTP_PERIOD);

export function generateSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

// The code the phone would show at `timeMs`.
export function generate(base32Secret: string, timeMs = Date.now(), digits = TOTP_DIGITS): string {
  const secret = base32Decode(base32Secret);
  if (!secret) throw new Error('invalid base32 secret');
  return hotp(secret, timeStep(timeMs), digits);
}

// Checks a code against steps now-1, now, now+1. Returns the step that matched (the caller stores it
// for replay protection) or null. Every candidate is compared, in constant time, without early exit.
export function verify(base32Secret: string, code: string, timeMs = Date.now()): number | null {
  const secret = base32Decode(base32Secret);
  if (!secret || !/^\d{6}$/.test(code)) return null;
  const current = timeStep(timeMs);
  let matched: number | null = null;
  for (let step = current - TOTP_WINDOW; step <= current + TOTP_WINDOW; step++) {
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code)) && matched === null) matched = step;
  }
  return matched;
}

// The URI inside the QR code (de-facto "Key URI format" of Google Authenticator).
export function otpauthUrl(base32Secret: string, username: string): string {
  const label = `jotia:${encodeURIComponent(username)}`;
  return (
    `otpauth://totp/${label}?secret=${base32Secret}&issuer=jotia` +
    `&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD}`
  );
}
