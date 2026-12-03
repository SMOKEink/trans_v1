import type { NextFunction, Request, Response } from 'express';
import { forbidden } from '../lib/errors';
import { config } from '../lib/config';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const publicOrigin = new URL(config.PUBLIC_URL).origin;

// CSRF protection, part 2 (part 1 = SameSite=Lax cookie): a write that uses the session cookie must
// come from our own site. Browsers always send the Origin header on these requests.
// The public API (/api/public/v1) uses an X-API-Key header and never the cookie, so it is not concerned.
export function originCheck(req: Request, _res: Response, next: NextFunction) {
  if (!UNSAFE.has(req.method) || req.path.startsWith('/public/')) return next();
  if (!req.headers.cookie) return next(); // no cookie → nothing a forged request could abuse
  if (isAllowedOrigin(req.get('origin'), req.get('host'))) return next();
  next(forbidden('ORIGIN_NOT_ALLOWED'));
}

// Our site = PUBLIC_URL, or the same host the request was sent to (e.g. 127.0.0.1:8443).
export function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return false;
  if (origin === publicOrigin) return true;
  try {
    return host !== undefined && new URL(origin).host === host;
  } catch {
    return false;
  }
}
