import type { CurrentUser } from '../lib/sessions';

// Fields our middlewares add to every request.
declare global {
  namespace Express {
    interface Request {
      user?: CurrentUser; // set when logged in (session cookie, 2FA done)
      sessionId?: string; // id of that session
      pendingSessionId?: string; // session waiting for the 2FA code (F12)
      apiUser?: CurrentUser; // set ONLY on /api/public/v1 by the X-API-Key middleware (F06)
      apiKeyId?: string; // id of that key (rate limit, last use)
    }
  }
}

export {};
