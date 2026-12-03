import { z } from './zod';

// Two-factor authentication (design 03 A3 → 2FA). Strict schemas: unknown fields are refused.

export const BACKUP_CODE_COUNT = 10;
export const BACKUP_CODE_LENGTH = 8;
// No 0 / O / 1 / I / L: easy to confuse when read from paper.
export const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TWO_FACTOR_MAX_ATTEMPTS = 5; // wrong codes before the login attempt is cancelled
export const TWO_FACTOR_PENDING_MINUTES = 5;

// The 6 digits an authenticator app shows.
export const totpCodeSchema = z.string().regex(/^\d{6}$/, 'INVALID_CODE');

// A backup code as typed by a human: we only bound the size, the service normalises it
// (upper case, spaces and dashes removed) and compares its hash.
export const backupCodeSchema = z.string().min(1).max(20);

// "A current code OR a backup code": exactly one of the two fields.
export const codeOrBackupSchema = z
  .strictObject({ code: totpCodeSchema.optional(), backupCode: backupCodeSchema.optional() })
  .refine((body) => (body.code === undefined) !== (body.backupCode === undefined), {
    path: ['code'],
    message: 'REQUIRED',
  });
export type CodeOrBackupInput = z.infer<typeof codeOrBackupSchema>;

// One field per form of the website (the API itself takes the combined schema above).
export const backupOnlySchema = z.strictObject({ backupCode: backupCodeSchema });
export type BackupOnlyInput = z.infer<typeof backupOnlySchema>;

// POST /api/two-factor/enable and /backup-codes: only a current TOTP code.
export const totpOnlySchema = z.strictObject({ code: totpCodeSchema });
export type TotpOnlyInput = z.infer<typeof totpOnlySchema>;

// POST /api/two-factor/setup
export interface TwoFactorSetupDto {
  otpauthUrl: string; // what the QR code contains
  secret: string; // base32, for typing by hand (shown once, never returned again)
  qrDataUrl: string; // "data:image/svg+xml;base64,…" ready for <img src>
}

export interface BackupCodesDto {
  backupCodes: string[]; // shown ONCE
}

export interface TwoFactorStatusDto {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesLeft: number;
}

// POST /api/auth/login when the account has 2FA: no user yet, only "send your code".
export interface TwoFactorRequiredDto {
  twoFactorRequired: true;
}
