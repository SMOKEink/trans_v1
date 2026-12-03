import { beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { sessionCookieOf, sessionSetCookie } from './helpers/cookies';
import { prisma } from '../src/lib/db';
import { createSession, SESSION_COOKIE } from '../src/lib/sessions';
import { describeBrowser } from '../src/modules/auth/dto';
import { resetAuthRateLimits } from '../src/modules/auth/limits';

beforeEach(() => resetAuthRateLimits());

// A second session (another browser) for the same user; returns its Cookie header.
async function otherSession(
  userId: string,
  userAgent = 'Mozilla/5.0 (Windows NT 10.0) Firefox/121.0',
) {
  const { token, session } = await createSession(userId, { userAgent });
  return { id: session.id, cookie: `${SESSION_COOKIE}=${token}` };
}

describe('F01 describeBrowser (tiny user-agent reader)', () => {
  it.each([
    [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      'Chrome on Linux',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/120.0 Safari/537.36 Edg/120.0',
      'Edge on Windows',
    ],
    ['Mozilla/5.0 (Windows NT 10.0; rv:121.0) Gecko/20100101 Firefox/121.0', 'Firefox on Windows'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Version/17.0 Safari/605.1.15',
      'Safari on macOS',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Safari/604.1',
      'Safari on iOS',
    ],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36', 'Chrome on Android'],
    ['vitest', 'Unknown'],
    [null, 'Unknown'],
  ])('%s → %s', (userAgent, expected) => {
    expect(describeBrowser(userAgent)).toBe(expected);
  });
});

describe('F01 GET /api/auth/sessions', () => {
  it('lists only my sessions, newest activity first, marks the current one', async () => {
    const { user, cookie, session } = await loggedInUser();
    const other = await otherSession(user.id);
    await prisma.session.update({
      where: { id: other.id },
      data: { lastActiveAt: new Date(Date.now() + 1000) },
    });
    const stranger = await loggedInUser();

    const res = await api(cookie).get('/api/auth/sessions');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.map((s: { id: string }) => s.id)).toEqual([other.id, session.id]);
    expect(res.body[0]).toMatchObject({ browser: 'Firefox on Windows', current: false });
    expect(res.body[1].current).toBe(true);
    expect(Object.keys(res.body[0]).sort()).toEqual([
      'browser',
      'createdAt',
      'current',
      'id',
      'lastActiveAt',
    ]);
    expect(JSON.stringify(res.body)).not.toContain(stranger.session.id);
  });

  it('401 when not logged in', async () => {
    expect((await api().get('/api/auth/sessions')).status).toBe(401);
  });
});

describe('F01 DELETE /api/auth/sessions/:id', () => {
  it('ends one of my other sessions (204) and that cookie stops working', async () => {
    const { user, cookie } = await loggedInUser();
    const other = await otherSession(user.id);
    const res = await api(cookie).delete(`/api/auth/sessions/${other.id}`);
    expect(res.status).toBe(204);
    expect(await prisma.session.count({ where: { id: other.id } })).toBe(0);
    expect((await api(other.cookie).get('/api/auth/me')).status).toBe(401);
    expect((await api(cookie).get('/api/auth/me')).status).toBe(200);
  });

  it('ending the current session = logout (cookie cleared)', async () => {
    const { session, cookie } = await loggedInUser();
    const res = await api(cookie).delete(`/api/auth/sessions/${session.id}`);
    expect(res.status).toBe(204);
    expect(sessionSetCookie(res)).toMatch(/jotia_session=;/);
    expect((await api(cookie).get('/api/auth/me')).status).toBe(401);
  });

  it("someone else's session → 404 and it stays alive", async () => {
    const { cookie } = await loggedInUser();
    const stranger = await loggedInUser();
    const res = await api(cookie).delete(`/api/auth/sessions/${stranger.session.id}`);
    expect(res.status).toBe(404);
    expect(await prisma.session.count({ where: { id: stranger.session.id } })).toBe(1);
  });

  it('unknown id → 404; not a UUID → 400; not logged in → 401', async () => {
    const { cookie } = await loggedInUser();
    const unknown = await api(cookie).delete(
      '/api/auth/sessions/00000000-0000-4000-8000-000000000000',
    );
    expect(unknown.status).toBe(404);
    expect((await api(cookie).delete('/api/auth/sessions/not-a-uuid')).status).toBe(400);
    expect(
      (await api().delete('/api/auth/sessions/00000000-0000-4000-8000-000000000000')).status,
    ).toBe(401);
  });
});

describe('F01 POST /api/auth/sessions/logout-others', () => {
  it('deletes every other session of the user, keeps the current and other users', async () => {
    const { user, cookie, session } = await loggedInUser();
    await otherSession(user.id);
    await otherSession(user.id);
    const stranger = await loggedInUser();

    const res = await api(cookie).post('/api/auth/sessions/logout-others');
    expect(res.status).toBe(204);
    const left = await prisma.session.findMany({ where: { userId: user.id } });
    expect(left.map((s) => s.id)).toEqual([session.id]);
    expect(await prisma.session.count({ where: { id: stranger.session.id } })).toBe(1);
  });

  it('401 when not logged in', async () => {
    expect((await api().post('/api/auth/sessions/logout-others')).status).toBe(401);
  });
});

describe('F01 POST /api/auth/password', () => {
  it('changes the password, kills other sessions, renews the current one', async () => {
    const { user, cookie, session } = await loggedInUser();
    const other = await otherSession(user.id);

    const res = await api(cookie)
      .post('/api/auth/password')
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'brand-new-pass!' });
    expect(res.status).toBe(204);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await bcrypt.compare('brand-new-pass!', row.passwordHash!)).toBe(true);

    // other session is gone
    expect((await api(other.cookie).get('/api/auth/me')).status).toBe(401);
    // the old cookie of the current session is dead, the NEW one works (same session row)
    expect((await api(cookie).get('/api/auth/me')).status).toBe(401);
    const newCookie = sessionCookieOf(res);
    expect(newCookie).not.toBe(cookie);
    expect((await api(newCookie).get('/api/auth/me')).status).toBe(200);
    const left = await prisma.session.findMany({ where: { userId: user.id } });
    expect(left.map((s) => s.id)).toEqual([session.id]);

    // login works with the new password only
    expect(
      (await api().post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD }))
        .status,
    ).toBe(401);
    expect(
      (await api().post('/api/auth/login').send({ email: user.email, password: 'brand-new-pass!' }))
        .status,
    ).toBe(200);
  });

  it('wrong current password → 400 WRONG_PASSWORD on the field, nothing changed', async () => {
    const { user, cookie } = await loggedInUser();
    const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const res = await api(cookie)
      .post('/api/auth/password')
      .send({ currentPassword: 'not-mine!!', newPassword: 'brand-new-pass!' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WRONG_PASSWORD');
    expect(res.body.error.fields).toEqual({ currentPassword: 'WRONG_PASSWORD' });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it('the new password must follow the rules (field code)', async () => {
    const { cookie } = await loggedInUser();
    const res = await api(cookie)
      .post('/api/auth/password')
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'nospecialchars1' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.newPassword).toBe('PASSWORD_NEEDS_SPECIAL');
  });

  it('a 42 account → 403 NOT_AN_EMAIL_ACCOUNT', async () => {
    const user = await prisma.user.create({
      data: { username: 'fortytwo2', authProvider: 'FORTY_TWO', fortyTwoId: 424243 },
    });
    const { token } = await createSession(user.id);
    const res = await api(`${SESSION_COOKIE}=${token}`)
      .post('/api/auth/password')
      .send({ currentPassword: 'whatever!', newPassword: 'brand-new-pass!' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NOT_AN_EMAIL_ACCOUNT');
  });

  it('too many wrong current passwords → 429', async () => {
    const { cookie } = await loggedInUser();
    const wrong = { currentPassword: 'not-mine!!', newPassword: 'brand-new-pass!' };
    for (let i = 0; i < 5; i++) {
      expect((await api(cookie).post('/api/auth/password').send(wrong)).status).toBe(400);
    }
    const res = await api(cookie)
      .post('/api/auth/password')
      .send({ ...wrong, currentPassword: TEST_PASSWORD });
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('401 when not logged in; garbage → clean 4xx', async () => {
    const body = { currentPassword: TEST_PASSWORD, newPassword: 'brand-new-pass!' };
    expect((await api().post('/api/auth/password').send(body)).status).toBe(401);
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((b) =>
      api(cookie)
        .post('/api/auth/password')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(b)),
    );
  });
});

describe('F01 POST /api/auth/email', () => {
  it('changes the email (lowercased) after re-confirming the password', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie)
      .post('/api/auth/email')
      .send({ currentPassword: TEST_PASSWORD, email: 'New.Address@Test.ma' });
    expect(res.status).toBe(200);
    expect(res.body.email).toBe('new.address@test.ma');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email).toBe(
      'new.address@test.ma',
    );
    // can log in with the new address
    const login = await api()
      .post('/api/auth/login')
      .send({ email: 'new.address@test.ma', password: TEST_PASSWORD });
    expect(login.status).toBe(200);
  });

  it('wrong password → 400 WRONG_PASSWORD', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie)
      .post('/api/auth/email')
      .send({ currentPassword: 'not-mine!!', email: 'other@test.ma' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WRONG_PASSWORD');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email).toBe(
      user.email,
    );
  });

  it('EMAIL_TAKEN (409) when another account has it', async () => {
    const { cookie } = await loggedInUser();
    const other = await createUser();
    const res = await api(cookie)
      .post('/api/auth/email')
      .send({ currentPassword: TEST_PASSWORD, email: other.email!.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(res.body.error.fields).toEqual({ email: 'EMAIL_TAKEN' });
  });

  it('two accounts racing for the same new email → one 200, one 409', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const body = { currentPassword: TEST_PASSWORD, email: 'contested@test.ma' };
    const [ra, rb] = await Promise.all([
      api(a.cookie).post('/api/auth/email').send(body),
      api(b.cookie).post('/api/auth/email').send(body),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    expect(await prisma.user.count({ where: { email: 'contested@test.ma' } })).toBe(1);
  });

  it('401 when not logged in; garbage → clean 4xx', async () => {
    const body = { currentPassword: TEST_PASSWORD, email: 'x@test.ma' };
    expect((await api().post('/api/auth/email').send(body)).status).toBe(401);
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((b) =>
      api(cookie)
        .post('/api/auth/email')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(b)),
    );
  });
});
