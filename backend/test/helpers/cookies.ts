import type { Response } from 'supertest';
import { SESSION_COOKIE } from '../../src/lib/sessions';

// All Set-Cookie headers of a response (supertest gives an array or nothing).
export function setCookies(res: Response): string[] {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  return Array.isArray(header) ? header : header ? [header] : [];
}

// The session cookie the browser would keep: the LAST Set-Cookie for our cookie name
// (a request can set it twice: the sliding refresh, then the new one). Returns the raw header.
export function sessionSetCookie(res: Response): string | undefined {
  return setCookies(res)
    .filter((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))
    .at(-1);
}

// "jotia_session=<token>" ready to send back as a Cookie header ('' if the cookie was cleared).
export function sessionCookieOf(res: Response): string {
  const raw = sessionSetCookie(res);
  if (!raw) throw new Error('no session cookie in response');
  return raw.split(';')[0]!;
}
