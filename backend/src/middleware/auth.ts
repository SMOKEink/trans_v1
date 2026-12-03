import type { NextFunction, Request, Response } from 'express';
import { ROLES, type Role } from '@jotia/shared';
import { forbidden, unauthenticated } from '../lib/errors';
import { SESSION_COOKIE, findValidSession, readCookie, setSessionCookie } from '../lib/sessions';

// Runs on every /api request: if a valid session cookie is present, fills req.user.
// Never refuses anything by itself (guests may browse); routes use requireUser / requireRole.
export async function loadSession(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return next();
  const session = await findValidSession(token);
  if (!session) return next();
  if (session.twoFactorPending) {
    req.pendingSessionId = session.id;
    return next();
  }
  req.user = session.user;
  req.sessionId = session.id;
  // Keep the cookie's lifetime in step with the (sliding) session.
  setSessionCookie(res, token, session.expiresAt);
  next();
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthenticated());
  next();
}

// Rank of each role: SUPER_ADMIN (4) > ADMIN (3) > MODERATOR (2) > USER (1).
export function roleRank(role: Role): number {
  return ROLES.indexOf(role) + 1;
}

export function requireRole(minimum: Role) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthenticated());
    if (roleRank(req.user.role) < roleRank(minimum)) return next(forbidden());
    next();
  };
}

// Returns the logged-in user inside a handler that is behind requireUser.
export function currentUser(req: Request) {
  if (!req.user) throw unauthenticated();
  return req.user;
}
