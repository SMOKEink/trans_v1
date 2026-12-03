import { z } from './zod';

// 42 login (F13). Every query string and every answer from 42 is checked with Zod before use.

// "?next=" must be a path on OUR site: starts with one "/", never "//host" or "/\host".
export const safeNextPath = z
  .string()
  .max(500)
  .refine((value) => /^\/(?![/\\])/.test(value) && !value.includes('\\'), 'INVALID_FORMAT');

// GET /api/auth/42?next=/sell&lang=fr
export const oauth42StartQuerySchema = z.strictObject({
  next: safeNextPath.optional(),
  lang: z.enum(['en', 'fr', 'ar']).optional(),
});

// GET /api/auth/42/callback: what 42 sends back. Success: code + state. Cancel: error (+ state).
export const oauth42CallbackQuerySchema = z.strictObject({
  code: z.string().min(1).max(512).optional(),
  state: z.string().min(1).max(256).optional(),
  error: z.string().max(100).optional(),
  error_description: z.string().max(1000).optional(),
});

// POST /oauth/token: we only need the access token.
export const fortyTwoTokenSchema = z.object({ access_token: z.string().min(1).max(4096) });

// GET /v2/me: we only keep the numeric id and the login.
export const fortyTwoMeSchema = z.object({
  id: z.number().int().positive(),
  login: z.string().min(1).max(100),
});

// What the browser keeps in the short-lived state cookie.
export const oauth42CookieSchema = z.strictObject({
  state: z.string().min(32).max(256),
  next: safeNextPath.optional(),
  lang: z.enum(['en', 'fr', 'ar']).optional(),
});
