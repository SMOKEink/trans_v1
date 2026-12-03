import { timingSafeEqual } from 'node:crypto';
import {
  oauth42CallbackQuerySchema,
  oauth42CookieSchema,
  USERNAME_MAX,
  usernameProblem,
  type Language,
} from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import type { User } from '../../generated/prisma/client';
import { config } from '../../lib/config';
import { randomToken } from '../../lib/crypto';
import { prisma } from '../../lib/db';
import { serviceUnavailable } from '../../lib/errors';
import { countSignup } from '../../lib/metrics';
import { finishLogin, type RequestContext } from '../auth/service';
import {
  callbackUrl,
  fetchFortyTwoIdentity,
  FortyTwoRefused,
  FortyTwoUnavailable,
} from './fortyTwoClient';

// 42 login business rules (design 03 A3 → "42 accounts"). No HTTP here: routes.ts reads the request.
// Flow: start() → browser goes to 42 → 42 sends the person back with ?code&state → handleCallback().

export const STATE_COOKIE = 'jotia_oauth_state';
export const STATE_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;

export const isAvailable = () =>
  Boolean(config.FORTY_TWO_CLIENT_ID && config.FORTY_TWO_CLIENT_SECRET);

// ---------- step 1: start ----------

export interface StartOptions {
  next?: string | undefined;
  lang?: 'en' | 'fr' | 'ar' | undefined;
}

// Returns the cookie value to remember and the 42 address to send the browser to.
export function start(options: StartOptions) {
  const state = randomToken(32); // 32 random bytes → 43 characters, impossible to guess
  const cookieValue = Buffer.from(JSON.stringify({ state, ...options })).toString('base64url');
  const url = new URL('/oauth/authorize', config.FORTY_TWO_API_URL);
  url.searchParams.set('client_id', config.FORTY_TWO_CLIENT_ID);
  url.searchParams.set('redirect_uri', callbackUrl());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'public');
  url.searchParams.set('state', state);
  return { cookieValue, url: url.toString() };
}

// ---------- step 2: callback ----------

export type CallbackOutcome =
  | {
      type: 'error';
      code: 'OAUTH_STATE_INVALID' | 'OAUTH_DENIED' | 'ACCOUNT_BANNED';
      reason?: string;
    }
  | { type: 'unavailable' }
  | { type: 'loggedIn' | 'twoFactor'; token: string; expiresAt: Date; next: string };

function readStateCookie(raw: string | undefined) {
  if (!raw) return null;
  try {
    const json: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const parsed = oauth42CookieSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Constant-time comparison: the time taken does not reveal how many characters were right.
function sameState(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function handleCallback(
  query: unknown,
  rawCookie: string | undefined,
  ctx: RequestContext,
): Promise<CallbackOutcome> {
  const parsedQuery = oauth42CallbackQuerySchema.safeParse(query);
  const cookie = readStateCookie(rawCookie);
  // CSRF protection: the `state` coming back must be the one WE gave THIS browser.
  if (!parsedQuery.success || !cookie || !parsedQuery.data.state) {
    return { type: 'error', code: 'OAUTH_STATE_INVALID' };
  }
  const { code, state, error } = parsedQuery.data;
  if (!sameState(state, cookie.state)) return { type: 'error', code: 'OAUTH_STATE_INVALID' };

  if (error) {
    return {
      type: 'error',
      code: error === 'access_denied' ? 'OAUTH_DENIED' : 'OAUTH_STATE_INVALID',
    };
  }
  if (!code) return { type: 'error', code: 'OAUTH_STATE_INVALID' };

  // Network calls to 42: here, never inside a database transaction.
  let identity;
  try {
    identity = await fetchFortyTwoIdentity(code);
  } catch (caught) {
    if (caught instanceof FortyTwoUnavailable) return { type: 'unavailable' };
    if (caught instanceof FortyTwoRefused) return { type: 'error', code: 'OAUTH_STATE_INVALID' };
    throw caught;
  }

  const language = (cookie.lang ?? 'en').toUpperCase() as Language;
  const { user, created } = await findOrCreateUser(identity.id, identity.login, language);
  if (user.bannedAt) {
    return { type: 'error', code: 'ACCOUNT_BANNED', reason: user.banReason ?? '' };
  }

  const result = await finishLogin(user, ctx, { isNewAccount: created });
  const next = cookie.next ?? '/';
  if ('twoFactorRequired' in result) {
    return { type: 'twoFactor', token: result.token, expiresAt: result.expiresAt, next };
  }
  return { type: 'loggedIn', token: result.token, expiresAt: result.expiresAt, next };
}

// ---------- the account ----------

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const validUsername = (name: string) =>
  name.length >= 3 && name.length <= USERNAME_MAX && usernameProblem(name) === null;

// The base of the username: the 42 login if it follows OUR rules, else a cleaned version
// ("42-bad" → "u_42-bad"), else "user_<42 id>" (always valid, always unique).
export function usernameBase(login: string, fortyTwoId: number): string {
  const lower = login.toLowerCase();
  if (validUsername(lower)) return lower;
  const cleaned = lower.replace(/[^a-z0-9_.-]/g, '_');
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `u_${cleaned}`;
  const candidate = prefixed.slice(0, USERNAME_MAX);
  if (validUsername(candidate)) return candidate;
  const padded = `u_${candidate}`.slice(0, USERNAME_MAX);
  return validUsername(padded) ? padded : `user_${fortyTwoId}`.slice(0, USERNAME_MAX);
}

// base, base_2, base_3… (the base is shortened so the suffix always fits in 20 characters).
export function usernameCandidate(base: string, attempt: number): string {
  if (attempt === 1) return base;
  const suffix = `_${attempt}`;
  return base.slice(0, USERNAME_MAX - suffix.length) + suffix;
}

const MAX_USERNAME_ATTEMPTS = 200;

async function findOrCreateUser(
  fortyTwoId: number,
  login: string,
  language: Language,
): Promise<{ user: User; created: boolean }> {
  // By the 42 ID, never by email (42 accounts have none, and the two account types are never
  // linked). deletedAt: null → an anonymized account's link is gone anyway; a new login = new account.
  const existing = () => prisma.user.findFirst({ where: { fortyTwoId, deletedAt: null } });
  const known = await existing();
  if (known) return { user: known, created: false };

  const base = usernameBase(login, fortyTwoId);
  for (let attempt = 1; attempt <= MAX_USERNAME_ATTEMPTS; attempt++) {
    try {
      const user = await prisma.user.create({
        data: {
          username: usernameCandidate(base, attempt),
          authProvider: 'FORTY_TWO',
          fortyTwoId,
          language,
        },
      });
      countSignup();
      return { user, created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Either the username is taken (try the next suffix) or the same person's other tab just
      // created the account (use it).
      const raced = await existing();
      if (raced) return { user: raced, created: false };
    }
  }
  throw serviceUnavailable();
}
