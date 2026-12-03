import type { Request, Response } from 'express';
import type { Role } from '@jotia/shared';
import { prisma } from './db';
import { randomToken, sha256 } from './crypto';

// Sessions stored in the database (no JWT): the browser keeps a random token in an httpOnly cookie,
// the database keeps only its SHA-256 hash. Logout, ban or role change take effect immediately.
// Design A3: sliding 7 days, absolute maximum 30 days, sliding update at most every 5 minutes.

export const SESSION_COOKIE = 'jotia_session';
const DAY = 24 * 60 * 60 * 1000;
export const SESSION_SLIDING_MS = 7 * DAY;
export const SESSION_ABSOLUTE_MS = 30 * DAY;
const SLIDE_EVERY_MS = 5 * 60 * 1000;

// The logged-in user as the rest of the backend sees it (never the raw database row).
export interface CurrentUser {
  id: string;
  username: string;
  role: Role;
}

export interface ValidSession {
  id: string;
  user: CurrentUser;
  twoFactorPending: boolean;
  expiresAt: Date;
}

// Creates a session and returns the token to put in the cookie (shown once, never stored).
export async function createSession(
  userId: string,
  options: { userAgent?: string; twoFactorPending?: boolean } = {},
) {
  const token = randomToken();
  const now = Date.now();
  const session = await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      twoFactorPending: options.twoFactorPending ?? false,
      expiresAt: new Date(now + SESSION_SLIDING_MS),
      userAgent: options.userAgent?.slice(0, 200),
    },
  });
  return { token, session };
}

// Finds the session behind a cookie token, or null if it is unknown, expired,
// or belongs to a banned / deleted user. Also extends the sliding expiry (max every 5 min).
export async function findValidSession(token: string): Promise<ValidSession | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: { select: { id: true, username: true, role: true, bannedAt: true, deletedAt: true } },
    },
  });
  if (!session) return null;

  const now = Date.now();
  const absoluteEnd = session.createdAt.getTime() + SESSION_ABSOLUTE_MS;
  if (session.expiresAt.getTime() <= now || absoluteEnd <= now) return null;
  if (session.user.bannedAt || session.user.deletedAt) return null;

  let expiresAt = session.expiresAt;
  if (now - session.lastActiveAt.getTime() > SLIDE_EVERY_MS) {
    expiresAt = new Date(Math.min(now + SESSION_SLIDING_MS, absoluteEnd));
    await prisma.session.updateMany({
      where: { id: session.id },
      data: { lastActiveAt: new Date(now), expiresAt },
    });
  }

  const { id, username, role } = session.user;
  return {
    id: session.id,
    user: { id, username, role },
    twoFactorPending: session.twoFactorPending,
    expiresAt,
  };
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript cannot read it (XSS cannot steal it)
    secure: true, // only sent over HTTPS
    sameSite: 'lax', // not sent with cross-site POSTs (CSRF protection, with the Origin check)
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
}

// Minimal cookie reader (we only need one cookie).
export function readCookie(req: Pick<Request, 'headers'>, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
