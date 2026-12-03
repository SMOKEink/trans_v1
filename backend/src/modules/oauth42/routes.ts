import { Router, type Request, type Response } from 'express';
import { oauth42StartQuerySchema } from '@jotia/shared';
import { rateLimit } from '../../lib/rate-limit';
import { readCookie, setSessionCookie } from '../../lib/sessions';
import { dropCurrentSession } from '../auth/routes';
import { loginIp } from '../auth/limits';
import * as service from './service';

// HTTP only. These routes are reached by BROWSER NAVIGATION (links and redirects), not by fetch:
// they answer with redirects to pages of the website, never with JSON error bodies.
export const oauth42Router = Router();

const cookieOptions = {
  httpOnly: true,
  secure: true,
  // Lax (not Strict): the callback is a top-level GET coming back from 42, Strict would drop it.
  sameSite: 'lax' as const,
  path: '/api/auth/42',
};

const ctxOf = (req: Request) => ({ ip: req.ip ?? 'unknown', userAgent: req.get('user-agent') });

// Design: "42 login unavailable" = status 503 AND a translated page. A browser navigation shows
// whatever we send, so: status 503 with a tiny HTML page that immediately moves on to the
// translated page of the website (meta refresh; the CSP does not block it) and offers a link.
// The tiny page has no words, so it needs no translation.
function sendUnavailable(res: Response) {
  res
    .status(503)
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(
      // No sentence on purpose (the server never sends text): language-neutral "42 → jotia".
      '<!doctype html><html><head><meta charset="utf-8">' +
        '<meta http-equiv="refresh" content="0;url=/login/42-unavailable">' +
        '<title>42</title></head><body>' +
        '<p><a href="/login/42-unavailable" dir="ltr">42 &rarr; jotia</a></p></body></html>',
    );
}

const loginError = (code: string, reason?: string) =>
  `/login?error=${code}` + (reason ? `&reason=${encodeURIComponent(reason.slice(0, 500))}` : '');

// Used by the login and signup pages to enable / disable the button.
oauth42Router.get('/status', (_req, res) => {
  res.json({ available: service.isAvailable() });
});

oauth42Router.get('/', (req, res) => {
  const query = oauth42StartQuerySchema.safeParse(req.query);
  // A bad ?next / ?lang is not worth an error page: just ignore it.
  const options = query.success ? query.data : {};
  if (!service.isAvailable()) return sendUnavailable(res);
  const { cookieValue, url } = service.start(options);
  res.cookie(service.STATE_COOKIE, cookieValue, {
    ...cookieOptions,
    maxAge: service.STATE_COOKIE_MAX_AGE_MS,
  });
  res.redirect(302, url);
});

oauth42Router.get(
  '/callback',
  rateLimit(loginIp, (req) => req.ip ?? 'unknown'),
  async (req, res) => {
    const rawCookie = readCookie(req, service.STATE_COOKIE);
    res.clearCookie(service.STATE_COOKIE, cookieOptions); // one use only, whatever happens next
    if (!service.isAvailable()) return sendUnavailable(res);

    const outcome = await service.handleCallback(req.query, rawCookie, ctxOf(req));
    switch (outcome.type) {
      case 'unavailable':
        return sendUnavailable(res);
      case 'error':
        return res.redirect(302, loginError(outcome.code, outcome.reason));
      case 'twoFactor':
      case 'loggedIn': {
        await dropCurrentSession(req); // a new login replaces the old session (no fixation)
        setSessionCookie(res, outcome.token, outcome.expiresAt);
        const next = encodeURIComponent(outcome.next);
        res.redirect(302, outcome.type === 'twoFactor' ? `/login/2fa?next=${next}` : outcome.next);
      }
    }
  },
);
