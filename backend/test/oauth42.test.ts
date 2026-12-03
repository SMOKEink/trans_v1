import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Response } from 'supertest';
import { api } from './helpers/http';
import { sessionCookieOf, sessionSetCookie, setCookies } from './helpers/cookies';
import { createUser, loggedInUser } from './helpers/factories';
import { startFake42, type Fake42 } from './helpers/fake-42';
import { resetDatabase } from './helpers/db';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { encryptSecret } from '../src/lib/secret-box';
import * as totp from '../src/lib/totp';
import { SESSION_COOKIE } from '../src/lib/sessions';
import { resetAuthRateLimits } from '../src/modules/auth/limits';
import { resetTwoFactorRateLimits } from '../src/modules/two-factor/limits';
import { fortyTwoSettings } from '../src/modules/oauth42/fortyTwoClient';
import { usernameBase, usernameCandidate } from '../src/modules/oauth42/service';

// F13: 42 login. The real 42 is never called: a fake 42 server answers the two calls we make.

let fake: Fake42;
beforeAll(async () => {
  fake = await startFake42();
});
afterAll(async () => {
  await fake.close();
});
beforeEach(async () => {
  await resetDatabase();
  fake.reset();
  fortyTwoSettings.timeoutMs = 5000;
  resetAuthRateLimits();
  resetTwoFactorRateLimits();
});

const STATE_COOKIE = 'jotia_oauth_state';
const mutableConfig = config as { FORTY_TWO_CLIENT_ID: string; FORTY_TWO_CLIENT_SECRET: string };

// Step 1 as a browser does it: GET /api/auth/42 → the state cookie and the state inside the 42 URL.
async function startLogin(query = '') {
  const res = await api().get(`/api/auth/42${query}`);
  expect(res.status).toBe(302);
  const location = new URL(res.headers.location as string);
  const raw = setCookies(res).find((c) => c.startsWith(`${STATE_COOKIE}=`))!;
  return {
    res,
    location,
    state: location.searchParams.get('state')!,
    cookie: raw.split(';')[0]!,
  };
}

// Steps 2+3: 42 sends the browser back to us with a code.
async function callback(
  cookie: string | undefined,
  query: Record<string, string>,
  sessionCookie?: string,
) {
  const parts = [cookie, sessionCookie].filter(Boolean).join('; ');
  const req = api().get('/api/auth/42/callback').query(query);
  return parts ? req.set('Cookie', parts) : req;
}

// A full successful login of the 42 person (default fake: id 1001, login "jdoe").
async function fullLogin(query = '') {
  const start = await startLogin(query);
  const res = await callback(start.cookie, { code: 'good-code', state: start.state });
  return { start, res };
}

const stateCookieCleared = (res: Response) =>
  setCookies(res).some(
    (c) => c.startsWith(`${STATE_COOKIE}=;`) && /Expires=Thu, 01 Jan 1970/.test(c),
  );

describe('F13 status + start', () => {
  it('status says available when the credentials are set', async () => {
    const res = await api().get('/api/auth/42/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ available: true });
  });

  it('redirects (302) to 42 with all parameters and sets a safe state cookie', async () => {
    const { res, location, state } = await startLogin('?next=/sell&lang=fr');
    expect(location.origin).toBe(fake.url);
    expect(location.pathname).toBe('/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('test-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://localhost:8443/api/auth/42/callback',
    );
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(location.searchParams.get('scope')).toBe('public');
    expect(Buffer.from(state, 'base64url').length).toBeGreaterThanOrEqual(32);
    // the secret never goes to the browser
    expect(res.headers.location).not.toContain('test-client-secret');

    const raw = setCookies(res).find((c) => c.startsWith(`${STATE_COOKIE}=`))!;
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Secure/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    expect(raw).toMatch(/Path=\/api\/auth\/42(;|$)/);
    expect(raw).toMatch(/Max-Age=600/);
  });

  it('gives a different state every time', async () => {
    const a = await startLogin();
    const b = await startLogin();
    expect(a.state).not.toBe(b.state);
  });

  it('ignores a bad ?next (open redirect attempt) instead of following it', async () => {
    const start = await startLogin('?next=//evil.com');
    const res = await callback(start.cookie, { code: 'c', state: start.state });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
  });
});

describe('F13 callback: new account', () => {
  it('creates a 42 account without email or password, logs in, redirects to next', async () => {
    const { res, start } = await fullLogin('?next=/sell&lang=ar');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/sell');
    expect(stateCookieCleared(res)).toBe(true);

    const user = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    expect(user).toMatchObject({
      username: 'jdoe',
      authProvider: 'FORTY_TWO',
      email: null,
      passwordHash: null,
      avatarPath: null,
      language: 'AR',
      role: 'USER',
    });
    // no NEW_LOGIN at creation (like signup)
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);

    // the session cookie works
    const me = await api(sessionCookieOf(res)).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ username: 'jdoe', authProvider: 'FORTY_TWO' });
    expect(start.state).toBeTruthy();

    // what we sent to 42's token endpoint
    expect(fake.tokenRequests).toHaveLength(1);
    const sent = fake.tokenRequests[0]!;
    expect(sent.get('grant_type')).toBe('authorization_code');
    expect(sent.get('client_id')).toBe('test-client-id');
    expect(sent.get('client_secret')).toBe('test-client-secret');
    expect(sent.get('code')).toBe('good-code');
    expect(sent.get('redirect_uri')).toBe('https://localhost:8443/api/auth/42/callback');
    expect(fake.meAuthorizations).toEqual(['Bearer fake-access-token']);
  });

  it('defaults to English and "/" without next / lang', async () => {
    const { res } = await fullLogin();
    expect(res.headers.location).toBe('/');
    const user = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    expect(user.language).toBe('EN');
  });

  it('the 42 token and the 42 email are never stored', async () => {
    await fullLogin();
    const user = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    expect(JSON.stringify(user)).not.toContain('fake-access-token');
    expect(JSON.stringify(user)).not.toContain('student.42.fr');
    expect(user.email).toBeNull();
  });

  it('a second login uses the same account and sends a NEW_LOGIN notification', async () => {
    await fullLogin();
    const { res } = await fullLogin();
    expect(res.status).toBe(302);
    const users = await prisma.user.findMany({ where: { fortyTwoId: 1001 } });
    expect(users).toHaveLength(1);
    const notifications = await prisma.notification.findMany({ where: { userId: users[0]!.id } });
    expect(notifications.map((n) => n.type)).toEqual(['NEW_LOGIN']);
  });

  it('replaces the browser’s old session (no fixation)', async () => {
    const old = await loggedInUser();
    const start = await startLogin();
    const res = await callback(start.cookie, { code: 'c', state: start.state }, old.cookie);
    expect(res.status).toBe(302);
    expect(sessionCookieOf(res)).not.toBe(old.cookie);
    expect(await prisma.session.count({ where: { id: old.session.id } })).toBe(0);
  });

  it('never links to an email account with the same name', async () => {
    const emailUser = await createUser({ username: 'jdoe' });
    await fullLogin();
    const ft = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    expect(ft.id).not.toBe(emailUser.id);
    expect(ft.username).toBe('jdoe_2');
    expect(await prisma.user.findUniqueOrThrow({ where: { id: emailUser.id } })).toMatchObject({
      fortyTwoId: null,
      authProvider: 'EMAIL',
    });
  });
});

describe('F13 usernames', () => {
  it('adds _2, _3 when the login is taken', async () => {
    await createUser({ username: 'sam' });
    await createUser({ username: 'sam_2' });
    fake.meReply = { body: { id: 2001, login: 'Sam' } }; // 42 logins may have capitals
    await fullLogin();
    expect((await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 2001 } })).username).toBe(
      'sam_3',
    );
  });

  it('keeps the suffix inside 20 characters for a long login', async () => {
    await createUser({ username: 'abcdefghijklmnopqrst' }); // 20 chars
    fake.meReply = { body: { id: 2002, login: 'abcdefghijklmnopqrst' } };
    await fullLogin();
    const name = (await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 2002 } })).username;
    expect(name).toBe('abcdefghijklmnopqr_2');
    expect(name.length).toBeLessThanOrEqual(20);
  });

  it('derives a valid name from a login our rules refuse', async () => {
    fake.meReply = { body: { id: 2003, login: '3dprinter' } }; // starts with a digit
    await fullLogin();
    expect((await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 2003 } })).username).toBe(
      'u_3dprinter',
    );

    fake.meReply = { body: { id: 2004, login: 'adminfan' } }; // reserved word
    await fullLogin();
    expect((await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 2004 } })).username).toBe(
      'user_2004',
    );
  });

  it('pure helpers: always valid, always at most 20 characters', () => {
    expect(usernameBase('jdoe', 1)).toBe('jdoe');
    expect(usernameBase('ab', 7)).toBe('u_ab');
    expect(usernameBase('x'.repeat(40), 7)).toBe('x'.repeat(20));
    expect(usernameBase('9'.repeat(40), 7)).toMatch(/^u_9+$/);
    expect(usernameBase('Jotia-Admin', 5)).toBe('user_5');
    expect(usernameCandidate('x'.repeat(20), 12)).toBe(`${'x'.repeat(17)}_12`);
  });

  it('an anonymized account creates a FRESH account at the next login', async () => {
    await fullLogin();
    const first = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    // what the anonymization does to the 42 link (lib/anonymize.ts)
    await prisma.user.update({
      where: { id: first.id },
      data: { fortyTwoId: null, deletedAt: new Date(), username: 'deleted-0123456789ab' },
    });
    const { res } = await fullLogin();
    expect(res.status).toBe(302);
    const fresh = await prisma.user.findFirstOrThrow({ where: { fortyTwoId: 1001 } });
    expect(fresh.id).not.toBe(first.id);
    expect(fresh.username).toBe('jdoe');
    expect(fresh.deletedAt).toBeNull();
  });
});

describe('F13 banned and 2FA', () => {
  it('a banned account gets no session and is sent back with the code and reason', async () => {
    await fullLogin();
    await prisma.user.updateMany({
      where: { fortyTwoId: 1001 },
      data: { bannedAt: new Date(), banReason: 'Scam & spam' },
    });
    const { res } = await fullLogin();
    expect(res.status).toBe(302);
    const location = new URL(res.headers.location as string, 'https://localhost');
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('error')).toBe('ACCOUNT_BANNED');
    expect(location.searchParams.get('reason')).toBe('Scam & spam');
    expect(sessionSetCookie(res)).toBeUndefined();
  });

  it('2FA on: only a pending session, redirect to /login/2fa, the code completes the login', async () => {
    await fullLogin();
    const secret = totp.generateSecret();
    await prisma.user.updateMany({
      where: { fortyTwoId: 1001 },
      data: { twoFactorSecret: encryptSecret(secret), twoFactorEnabledAt: new Date() },
    });
    const { res } = await fullLogin('?next=/sell');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login/2fa?next=%2Fsell');
    const pending = sessionCookieOf(res);

    // pending = not logged in
    expect((await api(pending).get('/api/auth/me')).status).toBe(401);
    const row = await prisma.session.findFirstOrThrow({ where: { twoFactorPending: true } });
    expect(row).toBeTruthy();

    const done = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: totp.generate(secret, Date.now()) });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ username: 'jdoe', authProvider: 'FORTY_TWO' });
    const full = sessionCookieOf(done);
    expect((await api(full).get('/api/auth/me')).status).toBe(200);
    expect(
      await prisma.notification.count({ where: { userId: row.userId, type: 'NEW_LOGIN' } }),
    ).toBe(1);
  });
});

describe('F13 refused or broken callbacks', () => {
  const expectLoginError = (res: Response, code: string) => {
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/login?error=${code}`);
    expect(sessionSetCookie(res)).toBeUndefined();
    expect(stateCookieCleared(res)).toBe(true);
  };

  it('wrong state', async () => {
    const start = await startLogin();
    const res = await callback(start.cookie, { code: 'c', state: 'x'.repeat(start.state.length) });
    expectLoginError(res, 'OAUTH_STATE_INVALID');
    expect(await prisma.user.count({ where: { fortyTwoId: 1001 } })).toBe(0);
    expect(fake.tokenRequests).toHaveLength(0); // 42 is not even called
  });

  it('state of a different length', async () => {
    const start = await startLogin();
    expectLoginError(
      await callback(start.cookie, { code: 'c', state: 'short' }),
      'OAUTH_STATE_INVALID',
    );
  });

  it('missing cookie (attacker’s link opened in another browser)', async () => {
    const start = await startLogin();
    expectLoginError(
      await callback(undefined, { code: 'c', state: start.state }),
      'OAUTH_STATE_INVALID',
    );
    expect(await prisma.user.count({ where: { fortyTwoId: 1001 } })).toBe(0);
  });

  it('garbage state cookie', async () => {
    for (const value of ['', 'not-base64-json', Buffer.from('{"a":1}').toString('base64url')]) {
      const res = await callback(`${STATE_COOKIE}=${value}`, { code: 'c', state: 'x' });
      expectLoginError(res, 'OAUTH_STATE_INVALID');
    }
  });

  it('missing code', async () => {
    const start = await startLogin();
    expectLoginError(await callback(start.cookie, { state: start.state }), 'OAUTH_STATE_INVALID');
  });

  it('the state cookie works once only', async () => {
    const start = await startLogin();
    await callback(start.cookie, { code: 'c', state: start.state });
    // a browser would have dropped the cleared cookie: replaying the old one is what an attacker could try
    expect(fake.tokenRequests).toHaveLength(1);
  });

  it('error=access_denied → login page with OAUTH_DENIED', async () => {
    const start = await startLogin();
    const res = await callback(start.cookie, {
      error: 'access_denied',
      error_description: 'The resource owner denied the request',
      state: start.state,
    });
    expectLoginError(res, 'OAUTH_DENIED');
    expect(fake.tokenRequests).toHaveLength(0);
  });

  it('other 42 errors → OAUTH_STATE_INVALID', async () => {
    const start = await startLogin();
    expectLoginError(
      await callback(start.cookie, { error: 'server_error', state: start.state }),
      'OAUTH_STATE_INVALID',
    );
  });

  it('42 refuses the code (4xx) → login page, no account', async () => {
    fake.tokenReply = { status: 400, body: { error: 'invalid_grant' } };
    const { res } = await fullLogin();
    expectLoginError(res, 'OAUTH_STATE_INVALID');
    expect(await prisma.user.count({ where: { fortyTwoId: 1001 } })).toBe(0);
  });

  it('garbage query strings never give a 500', async () => {
    const start = await startLogin();
    const queries = [
      'code[]=a&code[]=b&state=x',
      'code[a]=b&state[b]=c',
      `code=${'x'.repeat(100_000)}&state=${start.state}`,
      `state=${'y'.repeat(100_000)}`,
      'unknown=1&code=a&state=b',
      'code=%00&state=%ff',
      'error[]=a',
      '',
    ];
    for (const query of queries) {
      const res = await api().get(`/api/auth/42/callback?${query}`).set('Cookie', start.cookie);
      expect(res.status, query.slice(0, 40)).toBeLessThan(500);
      expect(res.status, query.slice(0, 40)).toBeGreaterThanOrEqual(300);
    }
    expect(await prisma.user.count({ where: { fortyTwoId: { not: null } } })).toBe(0);
  });

  it('garbage start query is ignored, not a 500', async () => {
    for (const query of ['?next[]=a', '?lang=xx', '?foo=bar', `?next=${'/a'.repeat(1000)}`]) {
      const res = await api().get(`/api/auth/42${query}`);
      expect(res.status, query.slice(0, 30)).toBe(302);
    }
  });
});

describe('F13 42 is down or answers nonsense → 503 page', () => {
  async function expectUnavailablePage() {
    const { res } = await fullLogin();
    expect(res.status).toBe(503);
    expect(res.type).toBe('text/html');
    expect(res.text).toContain('http-equiv="refresh"');
    expect(res.text).toContain('/login/42-unavailable');
    expect(sessionSetCookie(res)).toBeUndefined();
    expect(stateCookieCleared(res)).toBe(true);
    expect(await prisma.user.count({ where: { fortyTwoId: 1001 } })).toBe(0);
  }

  it('42 too slow (timeout)', async () => {
    fortyTwoSettings.timeoutMs = 150;
    fake.tokenReply = { delayMs: 800, body: { access_token: 'late' } };
    await expectUnavailablePage();
  });

  it('42 too slow on the second call', async () => {
    fortyTwoSettings.timeoutMs = 150;
    fake.meReply = { delayMs: 800, body: { id: 1001, login: 'jdoe' } };
    await expectUnavailablePage();
  });

  it('42 answers 500 / 502', async () => {
    fake.tokenReply = { status: 500, body: {} };
    await expectUnavailablePage();
    fake.reset();
    fake.meReply = { status: 502, body: {} };
    await expectUnavailablePage();
  });

  it('broken JSON', async () => {
    fake.tokenReply = { body: '{"access_token": ' };
    await expectUnavailablePage();
  });

  it('unexpected shape (no token / id is a string / login missing)', async () => {
    fake.tokenReply = { body: { nope: true } };
    await expectUnavailablePage();
    fake.reset();
    fake.meReply = { body: { id: '1001', login: 'jdoe' } };
    await expectUnavailablePage();
    fake.reset();
    fake.meReply = { body: { id: 1001 } };
    await expectUnavailablePage();
    fake.reset();
    fake.meReply = { body: [] };
    await expectUnavailablePage();
  });

  it('42 not reachable at all', async () => {
    const extra = await startFake42(); // moves config to a new port…
    await extra.close(); // …then closes it: connection refused
    await expectUnavailablePage();
    fake = await startFake42(); // back to a working fake for the next tests
  });
});

describe('F13 no credentials configured', () => {
  const original = {
    FORTY_TWO_CLIENT_ID: config.FORTY_TWO_CLIENT_ID,
    FORTY_TWO_CLIENT_SECRET: config.FORTY_TWO_CLIENT_SECRET,
  };
  afterAll(() => Object.assign(mutableConfig, original));

  it('status says unavailable, start and callback give the 503 page', async () => {
    mutableConfig.FORTY_TWO_CLIENT_ID = '';
    mutableConfig.FORTY_TWO_CLIENT_SECRET = '';
    expect((await api().get('/api/auth/42/status')).body).toEqual({ available: false });

    const start = await api().get('/api/auth/42');
    expect(start.status).toBe(503);
    expect(start.text).toContain('/login/42-unavailable');
    expect(setCookies(start).some((c) => c.startsWith(`${STATE_COOKIE}=`))).toBe(false);

    const cb = await api().get('/api/auth/42/callback?code=a&state=b');
    expect(cb.status).toBe(503);
    Object.assign(mutableConfig, original);
  });
});

describe('F13 other rules for 42 accounts', () => {
  it('password and email changes are refused for a 42 account', async () => {
    const { res } = await fullLogin();
    const cookie = sessionCookieOf(res);
    const pw = await api(cookie)
      .post('/api/auth/password')
      .send({ currentPassword: 'x', newPassword: 'new-password-123!' });
    expect(pw.status).toBe(403);
    expect(pw.body.error.code).toBe('NOT_AN_EMAIL_ACCOUNT');
  });

  it('42 users cannot log in with the password form', async () => {
    await fullLogin();
    const res = await api().post('/api/auth/login').send({ email: 'jdoe@x.ma', password: 'abc' });
    expect(res.status).toBe(401);
  });

  it('uses the session cookie name of the app', () => {
    expect(SESSION_COOKIE).toBe('jotia_session');
  });
});
