import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { sessionCookieOf, sessionSetCookie } from './helpers/cookies';
import { prisma } from '../src/lib/db';
import { sha256 } from '../src/lib/crypto';
import { resetAuthRateLimits } from '../src/modules/auth/limits';

const validSignup = (n: string) => ({
  email: `Signup.${n}@Test.ma`,
  username: `signup${n}`,
  password: 'secret-pass!',
  language: 'FR',
});

beforeEach(() => resetAuthRateLimits());

describe('F01 POST /api/auth/signup', () => {
  it('creates the account, logs in (201 + cookie) and stores a bcrypt hash', async () => {
    const res = await api().post('/api/auth/signup').send(validSignup('a'));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      username: 'signupa',
      email: 'signup.a@test.ma', // lowercased
      authProvider: 'EMAIL',
      role: 'USER',
      language: 'FR',
      twoFactorEnabled: false,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|twoFactorSecret/);

    const user = await prisma.user.findUniqueOrThrow({ where: { username: 'signupa' } });
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(user.passwordHash).not.toContain('secret-pass');
    expect(await bcrypt.compare('secret-pass!', user.passwordHash!)).toBe(true);

    // the cookie works: /me answers
    const cookie = sessionCookieOf(res);
    const me = await api(cookie).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(user.id);
    // only the HASH of the token is stored
    const token = cookie.split('=')[1]!;
    expect(await prisma.session.count({ where: { tokenHash: sha256(token) } })).toBe(1);
  });

  it('sets the cookie HttpOnly, Secure, SameSite=Lax', async () => {
    const res = await api().post('/api/auth/signup').send(validSignup('flags'));
    const raw = sessionSetCookie(res)!;
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Secure/i);
    expect(raw).toMatch(/SameSite=Lax/i);
  });

  it('does NOT create a NEW_LOGIN notification (signup is the first login)', async () => {
    const res = await api().post('/api/auth/signup').send(validSignup('nonotif'));
    expect(await prisma.notification.count({ where: { userId: res.body.id } })).toBe(0);
  });

  it('EMAIL_TAKEN (409, also on the field), case-insensitive', async () => {
    await api().post('/api/auth/signup').send(validSignup('dup1'));
    const res = await api()
      .post('/api/auth/signup')
      .send({ ...validSignup('dup2'), email: 'SIGNUP.DUP1@test.ma' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(res.body.error.fields).toEqual({ email: 'EMAIL_TAKEN' });
  });

  it('USERNAME_TAKEN (409)', async () => {
    await api().post('/api/auth/signup').send(validSignup('dup3'));
    const res = await api()
      .post('/api/auth/signup')
      .send({ ...validSignup('dup4'), username: 'signupdup3' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USERNAME_TAKEN');
    expect(res.body.error.fields).toEqual({ username: 'USERNAME_TAKEN' });
  });

  it('two simultaneous signups with the same email → exactly one 201 and one 409', async () => {
    const [a, b] = await Promise.all([
      api()
        .post('/api/auth/signup')
        .send({ ...validSignup('race1'), email: 'race@test.ma' }),
      api()
        .post('/api/auth/signup')
        .send({ ...validSignup('race2'), email: 'race@test.ma' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('EMAIL_TAKEN');
    expect(await prisma.user.count({ where: { email: 'race@test.ma' } })).toBe(1);
  });

  it('two simultaneous signups with the same username → exactly one 201 and one 409', async () => {
    const [a, b] = await Promise.all([
      api()
        .post('/api/auth/signup')
        .send({ ...validSignup('race3'), username: 'racename' }),
      api()
        .post('/api/auth/signup')
        .send({ ...validSignup('race4'), username: 'racename' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('USERNAME_TAKEN');
  });

  it('refuses weak passwords, reserved usernames and unknown fields with field codes', async () => {
    const res = await api().post('/api/auth/signup').send({
      email: 'nope',
      username: 'myadminname',
      password: 'short',
      language: 'DE',
      role: 'ADMIN',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.fields).toMatchObject({
      email: 'INVALID_EMAIL',
      username: 'USERNAME_RESERVED',
      password: 'TOO_SHORT:8',
      language: 'INVALID_VALUE',
      role: 'UNKNOWN_FIELD',
    });
    const noSpecial = await api()
      .post('/api/auth/signup')
      .send({ ...validSignup('weak'), password: 'abcdefgh12' });
    expect(noSpecial.body.error.fields.password).toBe('PASSWORD_NEEDS_SPECIAL');
    const tooLong = await api()
      .post('/api/auth/signup')
      .send({ ...validSignup('long'), password: 'é!'.repeat(40) });
    expect(tooLong.body.error.fields.password).toBe('TOO_LONG_BYTES:72');
  });

  it('garbage input → clean 4xx, never 500', async () => {
    await expectGarbageRejected((body) =>
      api()
        .post('/api/auth/signup')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });
});

describe('F01 POST /api/auth/login', () => {
  it('logs in with the right password: 200, new cookie, new session, user DTO', async () => {
    const user = await createUser();
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, email: user.email });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
    const me = await api(sessionCookieOf(res)).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it('gives a different token at every login (no session fixation)', async () => {
    const user = await createUser();
    const body = { email: user.email, password: TEST_PASSWORD };
    const a = await api().post('/api/auth/login').send(body);
    const b = await api().post('/api/auth/login').send(body);
    expect(sessionCookieOf(a)).not.toBe(sessionCookieOf(b));
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(2);
  });

  it('email is case-insensitive', async () => {
    const user = await createUser();
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email!.toUpperCase(), password: TEST_PASSWORD });
    expect(res.status).toBe(200);
  });

  it('wrong password and unknown email give the SAME answer (INVALID_CREDENTIALS, 401)', async () => {
    const user = await createUser();
    const wrong = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'nope-nope!' });
    const unknown = await api()
      .post('/api/auth/login')
      .send({ email: 'ghost@test.ma', password: 'nope-nope!' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('an unknown email still runs one bcrypt comparison (same timing as a real account)', async () => {
    const spy = vi.spyOn(bcrypt, 'compare');
    await api().post('/api/auth/login').send({ email: 'ghost2@test.ma', password: 'nope-nope!' });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('a 42 account (no password) → INVALID_CREDENTIALS', async () => {
    await prisma.user.create({
      data: { username: 'fortytwo1', authProvider: 'FORTY_TWO', fortyTwoId: 424242 },
    });
    const res = await api()
      .post('/api/auth/login')
      .send({ email: 'fortytwo1@test.ma', password: TEST_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('a deleted account → INVALID_CREDENTIALS', async () => {
    const user = await createUser();
    await prisma.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('a banned account with the right password → 403 ACCOUNT_BANNED + reason, no session', async () => {
    const user = await createUser();
    await prisma.user.update({
      where: { id: user.id },
      data: { bannedAt: new Date(), banReason: 'Scam attempts' },
    });
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_BANNED');
    expect(res.body.error.details).toEqual({ reason: 'Scam attempts' });
    expect(sessionSetCookie(res)).toBeUndefined();
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    // a banned account with a WRONG password learns nothing
    const wrong = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'nope-nope!' });
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('creates a NEW_LOGIN notification on a login after signup (not at signup)', async () => {
    const signup = await api().post('/api/auth/signup').send(validSignup('notif'));
    const id = signup.body.id as string;
    expect(await prisma.notification.count({ where: { userId: id } })).toBe(0);

    const res = await api()
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36')
      .send({ email: 'signup.notif@test.ma', password: 'secret-pass!' });
    expect(res.status).toBe(200);
    const notifications = await prisma.notification.findMany({ where: { userId: id } });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ type: 'NEW_LOGIN', actorId: null });
    expect((notifications[0]!.data as { userAgent: string }).userAgent).toContain('Chrome');
  });

  it('a new login replaces the session the browser already had', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie)
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
    expect((await api(cookie).get('/api/auth/me')).status).toBe(401);
  });

  it('garbage input → clean 4xx, never 500', async () => {
    await expectGarbageRejected((body) =>
      api()
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  describe('rate limits', () => {
    const ipA = '10.0.0.1';
    const ipB = '10.0.0.2';
    const attempt = (email: string, password: string, ip: string) =>
      api().post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password });

    it('5 failures per (email + IP) → 429 with Retry-After, even with the right password', async () => {
      const user = await createUser();
      for (let i = 0; i < 5; i++) {
        expect((await attempt(user.email!, 'wrong-pass!', ipA)).status).toBe(401);
      }
      const blocked = await attempt(user.email!, TEST_PASSWORD, ipA);
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    });

    it("an attacker's failures do not block the real owner from another IP", async () => {
      const user = await createUser();
      for (let i = 0; i < 6; i++) await attempt(user.email!, 'wrong-pass!', ipA);
      const owner = await attempt(user.email!, TEST_PASSWORD, ipB);
      expect(owner.status).toBe(200);
    });

    it('successful logins do not count as failures', async () => {
      const user = await createUser();
      for (let i = 0; i < 8; i++) {
        expect((await attempt(user.email!, TEST_PASSWORD, ipA)).status).toBe(200);
      }
    });

    it('30 attempts per minute per account, whatever the IP → 429', async () => {
      const user = await createUser();
      for (let i = 0; i < 30; i++) {
        const res = await attempt(user.email!, 'wrong-pass!', `10.1.0.${i + 1}`);
        expect(res.status).toBe(401);
      }
      const res = await attempt(user.email!, TEST_PASSWORD, '10.1.1.1');
      expect(res.status).toBe(429);
    });
  });
});

describe('F01 POST /api/auth/logout', () => {
  it('204, deletes the session in the database and clears the cookie', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(sessionSetCookie(res)).toMatch(/jotia_session=;/);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect((await api(cookie).get('/api/auth/me')).status).toBe(401);
  });

  it('401 when not logged in', async () => {
    expect((await api().post('/api/auth/logout')).status).toBe(401);
  });

  it('only ends the current session, not the user’s other ones', async () => {
    const { user, cookie } = await loggedInUser();
    await prisma.session.create({
      data: { tokenHash: 'x'.repeat(64), userId: user.id, expiresAt: new Date(Date.now() + 1e6) },
    });
    await api(cookie).post('/api/auth/logout');
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });
});

describe('F01 GET /api/auth/me', () => {
  it('returns the current user', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, username: user.username, email: user.email });
    expect(res.body.avatarUrl).toBeNull();
    expect(res.body.createdAt).toEqual(expect.any(String));
  });

  it('401 when not logged in or with a bogus cookie', async () => {
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api('jotia_session=bogus').get('/api/auth/me')).status).toBe(401);
  });

  it('401 for a banned user with a still-existing session', async () => {
    const { user, cookie } = await loggedInUser();
    await prisma.user.update({ where: { id: user.id }, data: { bannedAt: new Date() } });
    expect((await api(cookie).get('/api/auth/me')).status).toBe(401);
  });
});

describe('F01 PATCH /api/auth/me/language', () => {
  it('saves the language in the profile', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).patch('/api/auth/me/language').send({ language: 'AR' });
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('AR');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).language).toBe('AR');
  });

  it('401 when not logged in', async () => {
    const res = await api().patch('/api/auth/me/language').send({ language: 'AR' });
    expect(res.status).toBe(401);
  });

  it('garbage input → clean 4xx, never 500', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .patch('/api/auth/me/language')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    const bad = await api(cookie).patch('/api/auth/me/language').send({ language: 'ar' });
    expect(bad.status).toBe(400);
  });
});

describe('F01 GET /api/auth/session (website "who am I", never 401)', () => {
  it('guest → 200 { user: null }; logged in → 200 with the user', async () => {
    const guest = await api().get('/api/auth/session');
    expect(guest.status).toBe(200);
    expect(guest.body).toEqual({ user: null });
    const { cookie, user } = await loggedInUser();
    const res = await api(cookie).get('/api/auth/session');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('garbage query is ignored safely (no input is read)', async () => {
    const res = await api().get('/api/auth/session?x[]=1&__proto__=2');
    expect(res.status).toBe(200);
  });
});
