import { Router, type Request, type Response } from 'express';
import {
  changeEmailSchema,
  changeLanguageSchema,
  changePasswordSchema,
  codeOrBackupSchema,
  idParamsSchema,
  loginSchema,
  signupSchema,
} from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { rateLimit } from '../../lib/rate-limit';
import { validate } from '../../lib/validate';
import { clearSessionCookie, setSessionCookie } from '../../lib/sessions';
import { closeSessionConnections } from '../../lib/socket';
import { unauthenticated } from '../../lib/errors';
import { prisma } from '../../lib/db';
import { signupIp } from './limits';
import { completeTwoFactor } from '../two-factor/service';
import * as service from './service';

// HTTP only: read the request, validate, call service.ts, send the answer.
// Every business rule lives in service.ts.
export const authRouter = Router();

const context = (req: Request): service.RequestContext => ({
  ip: req.ip ?? 'unknown',
  userAgent: req.get('user-agent'),
});

const sessionIdOf = (req: Request) => {
  if (!req.sessionId) throw unauthenticated();
  return req.sessionId;
};

// If the browser already had a session, a new login replaces it (no orphan session left behind).
export async function dropCurrentSession(req: Request) {
  if (req.pendingSessionId) {
    await prisma.session.deleteMany({ where: { id: req.pendingSessionId } });
  }
  if (!req.sessionId) return;
  await prisma.session.deleteMany({ where: { id: req.sessionId } });
  closeSessionConnections(req.sessionId);
}

function sendLoggedIn(res: Response, status: number, result: service.LoggedIn) {
  setSessionCookie(res, result.token, result.expiresAt);
  res.status(status).json(result.user);
}

authRouter.post(
  '/signup',
  rateLimit(signupIp, (req) => req.ip ?? 'unknown'),
  async (req, res) => {
    const input = validate(signupSchema, req.body);
    const result = await service.signup(input, context(req));
    await dropCurrentSession(req);
    sendLoggedIn(res, 201, result);
  },
);

authRouter.post('/login', async (req, res) => {
  const input = validate(loginSchema, req.body);
  const result = await service.login(input, context(req));
  await dropCurrentSession(req);
  if ('twoFactorRequired' in result) {
    // Not a login yet: the cookie holds a pending session, the browser must now send the 2FA code.
    setSessionCookie(res, result.token, result.expiresAt);
    res.json({ twoFactorRequired: true });
    return;
  }
  sendLoggedIn(res, 200, result);
});

// Second step of a 2FA login. Needs the PENDING session cookie; answers like a normal login with a
// brand-new session token.
authRouter.post('/two-factor', async (req, res) => {
  if (!req.pendingSessionId) throw unauthenticated();
  const input = validate(codeOrBackupSchema, req.body);
  sendLoggedIn(res, 200, await completeTwoFactor(req.pendingSessionId, input, context(req)));
});

authRouter.post('/logout', requireUser, async (req, res) => {
  await service.endSession(currentUser(req).id, sessionIdOf(req));
  clearSessionCookie(res);
  res.status(204).end();
});

// For the website: "who am I?" answered with 200 for everybody ({ user: null } for guests), so a
// guest's page load never shows a red 401 line in the browser console.
authRouter.get('/session', async (req, res) => {
  res.json({ user: req.user ? await service.getMe(req.user.id) : null });
});

authRouter.get('/me', requireUser, async (req, res) => {
  res.json(await service.getMe(currentUser(req).id));
});

authRouter.patch('/me/language', requireUser, async (req, res) => {
  const { language } = validate(changeLanguageSchema, req.body);
  res.json(await service.changeLanguage(currentUser(req).id, language));
});

authRouter.get('/sessions', requireUser, async (req, res) => {
  res.json(await service.listSessions(currentUser(req).id, sessionIdOf(req)));
});

// (Different method from DELETE "/sessions/:id", so the two never clash.)
authRouter.post('/sessions/logout-others', requireUser, async (req, res) => {
  await service.endOtherSessions(currentUser(req).id, sessionIdOf(req));
  res.status(204).end();
});

authRouter.delete('/sessions/:id', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.endSession(currentUser(req).id, id);
  if (id === req.sessionId) clearSessionCookie(res); // ended our own session = logout
  res.status(204).end();
});

authRouter.post('/password', requireUser, async (req, res) => {
  const input = validate(changePasswordSchema, req.body);
  const { token, expiresAt } = await service.changePassword(
    currentUser(req).id,
    sessionIdOf(req),
    input,
  );
  setSessionCookie(res, token, expiresAt); // the current session gets a new token
  res.status(204).end();
});

authRouter.post('/email', requireUser, async (req, res) => {
  const input = validate(changeEmailSchema, req.body);
  res.json(await service.changeEmail(currentUser(req).id, input));
});
