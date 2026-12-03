import { z } from './zod';
import { LANGUAGES } from './lists';
import { emailSchema, passwordSchema, usernameSchema } from './rules';

// Request bodies of /api/auth/* (design A3). Strict: unknown fields are refused.

// A password typed to PROVE who you are (login, re-confirmation): we do not re-apply the creation
// rules (an old password must still work); we only bound the size.
const existingPasswordSchema = z.string().min(1).max(200);

export const languageSchema = z.enum(LANGUAGES);

export const signupSchema = z.strictObject({
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
  language: languageSchema,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: existingPasswordSchema,
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changeLanguageSchema = z.strictObject({ language: languageSchema });

export const changePasswordSchema = z.strictObject({
  currentPassword: existingPasswordSchema,
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const changeEmailSchema = z.strictObject({
  currentPassword: existingPasswordSchema,
  email: emailSchema,
});
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

// One line of "Settings → Security → sessions".
export interface SessionDto {
  id: string;
  browser: string; // e.g. "Chrome on Linux" ("Unknown" when we cannot tell)
  lastActiveAt: string;
  createdAt: string;
  current: boolean;
}
