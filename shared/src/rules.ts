import { z } from './zod';

// Account rules (design A3). The SAME rules run in the form (while typing) and on the server.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
const USERNAME_PATTERN = /^[a-z][a-z0-9_.-]*$/;
// Names that could be used to impersonate the team (refused anywhere in the username).
export const RESERVED_USERNAME_WORDS = ['admin', 'moderator', 'jotia', 'support', 'staff'];

export function usernameProblem(username: string): string | null {
  if (!USERNAME_PATTERN.test(username)) return 'USERNAME_CHARACTERS';
  if (username.startsWith('deleted-')) return 'USERNAME_RESERVED';
  if (RESERVED_USERNAME_WORDS.some((word) => username.includes(word))) return 'USERNAME_RESERVED';
  return null;
}

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN)
  .max(USERNAME_MAX)
  .superRefine((value, ctx) => {
    const problem = usernameProblem(value);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72; // bcrypt ignores everything after 72 bytes

// "Special character" = anything that is not a letter or a digit, in any language.
export function hasSpecialCharacter(password: string): boolean {
  return /[^\p{L}\p{N}]/u.test(password);
}

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN)
  .superRefine((value, ctx) => {
    if (!hasSpecialCharacter(value)) {
      ctx.addIssue({ code: 'custom', message: 'PASSWORD_NEEDS_SPECIAL' });
    }
    if (passwordByteLength(value) > PASSWORD_MAX_BYTES) {
      ctx.addIssue({ code: 'custom', message: `TOO_LONG_BYTES:${PASSWORD_MAX_BYTES}` });
    }
  });

export const EMAIL_MAX = 254;

export const emailSchema = z.string().trim().toLowerCase().max(EMAIL_MAX).pipe(z.email());

export const BIO_MAX = 300;
