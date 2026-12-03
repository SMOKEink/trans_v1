import { beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '@jotia/shared';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { sessionCookieOf } from './helpers/cookies';
import { prisma } from '../src/lib/db';
import { sha256 } from '../src/lib/crypto';
import { SESSION_COOKIE } from '../src/lib/sessions';
import { decryptSecret, encryptSecret } from '../src/lib/secret-box';
import * as totp from '../src/lib/totp';
import { resetAuthRateLimits } from '../src/modules/auth/limits';
import { resetTwoFactorRateLimits } from '../src/modules/two-factor/limits';
import { verifyTwoFactorCode } from '../src/modules/two-factor/service';

beforeEach(() => {
  resetAuthRateLimits();
  resetTwoFactorRateLimits();
});

const BACKUP = ['AAAA2222', 'BBBB3333', 'CCCC4444'];

// A user with 2FA already on (secret stored encrypted, 3 known backup codes).
async function userWith2fa(role: Role = 'USER') {
  const user = await createUser({ role });
  const secret = totp.generateSecret();
  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorSecret: encryptSecret(secret), twoFactorEnabledAt: new Date() },
  });
  await prisma.backupCode.createMany({
    data: BACKUP.map((code) => ({ userId: user.id, codeHash: sha256(code) })),
  });
  return { user, secret };
}

// Forget the last accepted step so the same test can use "the current code" again.
const forgetStep = (userId: string) =>
  prisma.user.update({ where: { id: userId }, data: { twoFactorLastStep: null } });

// First half of a 2FA login: returns the pending cookie.
async function passwordLogin(email: string | null) {
  const res = await api().post('/api/auth/login').send({ email, password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ twoFactorRequired: true });
  return sessionCookieOf(res);
}

const now = () => Date.now();
const codeOf = (secret: string, offsetMs = 0) => totp.generate(secret, now() + offsetMs);
const wrong = (secret: string) => {
  const good = new Set([-30_000, 0, 30_000].map((o) => codeOf(secret, o)));
  for (let i = 0; i < 1000; i++) {
    const candidate = String(100000 + i);
    if (!good.has(candidate)) return candidate;
  }
  throw new Error('unreachable');
};

describe('F12 setup + enable', () => {
  it('rejects guests and pending sessions', async () => {
    expect((await api().post('/api/two-factor/setup').send({})).status).toBe(401);
    expect((await api().get('/api/two-factor/status')).status).toBe(401);
    const { user } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    expect((await api(pending).get('/api/two-factor/status')).status).toBe(401);
    expect((await api(pending).post('/api/two-factor/setup').send({})).status).toBe(401);
  });

  it('setup stores an ENCRYPTED inactive secret and returns QR + text key; enable activates', async () => {
    const { user, cookie } = await loggedInUser();
    const setup = await api(cookie).post('/api/two-factor/setup').send({});
    expect(setup.status).toBe(200);
    const { secret, otpauthUrl, qrDataUrl } = setup.body as Record<string, string>;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUrl).toContain(`secret=${secret}`);
    expect(otpauthUrl).toContain(`otpauth://totp/jotia:${user.username}`);
    expect(qrDataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(Buffer.from(qrDataUrl.split(',')[1]!, 'base64').toString()).toContain('<svg');

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.twoFactorSecret).not.toContain(secret);
    expect(decryptSecret(stored.twoFactorSecret!)).toBe(secret);
    expect(stored.twoFactorEnabledAt).toBeNull(); // not active yet
    expect((await api(cookie).get('/api/two-factor/status')).body).toEqual({
      enabled: false,
      enabledAt: null,
      backupCodesLeft: 0,
    });

    // wrong code: 400, still inactive
    const bad = await api(cookie)
      .post('/api/two-factor/enable')
      .send({ code: wrong(secret) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');

    const code = codeOf(secret);
    const ok = await api(cookie).post('/api/two-factor/enable').send({ code });
    expect(ok.status).toBe(200);
    const codes = ok.body.backupCodes as string[];
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.twoFactorEnabledAt).not.toBeNull();
    expect(after.twoFactorLastStep).toBe(totp.timeStep(now()));
    // codes stored as hashes only
    const rows = await prisma.backupCode.findMany({ where: { userId: user.id } });
    expect(rows.map((r) => r.codeHash).sort()).toEqual(codes.map(sha256).sort());
    // the status is visible, the secret never is
    const status = await api(cookie).get('/api/two-factor/status');
    expect(status.body).toMatchObject({ enabled: true, backupCodesLeft: 10 });
    expect(JSON.stringify(status.body)).not.toContain(secret);
    const me = await api(cookie).get('/api/auth/me');
    expect(me.body.twoFactorEnabled).toBe(true);
    expect(JSON.stringify(me.body)).not.toContain('twoFactorSecret');

    // TWO_FACTOR_ENABLED notification
    const notifications = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(notifications.map((n) => n.type)).toEqual(['TWO_FACTOR_ENABLED']);
  });

  it('a new setup replaces an abandoned secret; setup/enable refused when already enabled', async () => {
    const { user, cookie } = await loggedInUser();
    const first = (await api(cookie).post('/api/two-factor/setup').send({})).body.secret;
    const second = (await api(cookie).post('/api/two-factor/setup').send({})).body.secret;
    expect(second).not.toBe(first);
    // the first secret no longer works
    const refused = await api(cookie)
      .post('/api/two-factor/enable')
      .send({ code: codeOf(first) === codeOf(second) ? '000000' : codeOf(first) });
    expect(refused.status).toBe(400);
    expect(
      (
        await api(cookie)
          .post('/api/two-factor/enable')
          .send({ code: codeOf(second) })
      ).status,
    ).toBe(200);

    const again = await api(cookie).post('/api/two-factor/setup').send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('TWO_FACTOR_ALREADY_ENABLED');
    const enableAgain = await api(cookie)
      .post('/api/two-factor/enable')
      .send({ code: codeOf(second, 30_000) });
    expect(enableAgain.status).toBe(409);
    expect(user.id).toBeTruthy();
  });

  it('enable without setup → 409; tampered stored secret → 400 (no 500)', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).post('/api/two-factor/enable').send({ code: '123456' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TWO_FACTOR_NOT_ENABLED');
    await prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: 'v1:aa:bb:cc' } });
    const tampered = await api(cookie).post('/api/two-factor/enable').send({ code: '123456' });
    expect(tampered.status).toBe(400);
  });

  it('garbage bodies on every 2FA route are clean 4xx', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/two-factor/enable')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/two-factor/disable')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/two-factor/backup-codes')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    const res = await api(cookie).post('/api/two-factor/setup').send({ extra: 1 });
    expect(res.status).toBe(400);
  });
});

describe('F12 login with 2FA', () => {
  it('password alone gives a pending session: not a login, no NEW_LOGIN yet', async () => {
    const { user } = await userWith2fa();
    const pending = await passwordLogin(user.email);

    for (const [method, url] of [
      ['get', '/api/auth/me'],
      ['get', '/api/auth/sessions'],
      ['get', '/api/notifications'],
      ['get', '/api/me/listings'],
      ['post', '/api/auth/logout'],
    ] as const) {
      expect((await api(pending)[method](url)).status, url).toBe(401);
    }
    const session = await api(pending).get('/api/auth/session');
    expect(session.status).toBe(200);
    expect(session.body).toEqual({ user: null });

    const rows = await prisma.session.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ twoFactorPending: true, failedTwoFactorAttempts: 0 });
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);
  });

  it('the right code gives a full session with a NEW token, then NEW_LOGIN', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    const res = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, twoFactorEnabled: true });
    const full = sessionCookieOf(res);
    expect(full).not.toBe(pending); // new token (no session fixation)

    expect((await api(full).get('/api/auth/me')).status).toBe(200);
    expect((await api(pending).get('/api/auth/me')).status).toBe(401); // old cookie is dead
    expect(await prisma.session.count({ where: { userId: user.id, twoFactorPending: true } })).toBe(
      0,
    );
    const notes = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(notes.map((n) => n.type)).toEqual(['NEW_LOGIN']);
  });

  it('needs a pending session: guests and full sessions get 401', async () => {
    const { cookie } = await loggedInUser();
    expect((await api().post('/api/auth/two-factor').send({ code: '123456' })).status).toBe(401);
    expect((await api(cookie).post('/api/auth/two-factor').send({ code: '123456' })).status).toBe(
      401,
    );
  });

  it('accepts a code from the previous and next step (clock drift)', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    const res = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret, -30_000) });
    expect(res.status).toBe(200);
  });

  it('wrong codes: 400 with attempts left, the 5th cancels the pending session', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    const bad = wrong(secret);
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await api(pending).post('/api/auth/two-factor').send({ code: bad });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
      expect(res.body.error.details.attemptsLeft).toBe(String(5 - attempt));
    }
    const last = await api(pending).post('/api/auth/two-factor').send({ code: bad });
    expect(last.status).toBe(401);
    expect(last.body.error.code).toBe('TWO_FACTOR_CANCELLED');
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    // even the right code no longer works: the user must log in again
    const late = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret) });
    expect(late.status).toBe(401);
  });

  it('pending older than 5 minutes → cancelled', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(now() - 6 * 60_000) },
    });
    const res = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TWO_FACTOR_CANCELLED');
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('replay: two simultaneous completions with the same code → exactly one succeeds', async () => {
    const { user, secret } = await userWith2fa();
    const pendingA = await passwordLogin(user.email);
    const pendingB = await passwordLogin(user.email);
    const code = codeOf(secret);
    const [a, b] = await Promise.all([
      api(pendingA).post('/api/auth/two-factor').send({ code }),
      api(pendingB).post('/api/auth/two-factor').send({ code }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
  });

  it('the same code used again later is refused (replay), a newer step is accepted', async () => {
    const { user, secret } = await userWith2fa();
    const code = codeOf(secret);
    const first = await passwordLogin(user.email);
    expect((await api(first).post('/api/auth/two-factor').send({ code })).status).toBe(200);
    const second = await passwordLogin(user.email);
    const replay = await api(second).post('/api/auth/two-factor').send({ code });
    expect(replay.status).toBe(400);
    const newer = await api(second)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret, 30_000) });
    expect(newer.status).toBe(200);
  });

  it('a backup code works once; concurrent use → one wins; the other login can retry', async () => {
    const { user } = await userWith2fa();
    const pendingA = await passwordLogin(user.email);
    const pendingB = await passwordLogin(user.email);
    const [a, b] = await Promise.all([
      api(pendingA).post('/api/auth/two-factor').send({ backupCode: 'aaaa-2222' }),
      api(pendingB).post('/api/auth/two-factor').send({ backupCode: 'AAAA2222' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
    const again = await passwordLogin(user.email);
    expect(
      (await api(again).post('/api/auth/two-factor').send({ backupCode: 'AAAA2222' })).status,
    ).toBe(400);
    expect(
      (await api(again).post('/api/auth/two-factor').send({ backupCode: 'BBBB3333' })).status,
    ).toBe(200);
    expect(await prisma.backupCode.count({ where: { userId: user.id, usedAt: null } })).toBe(1);
  });

  it('sends exactly one of code / backupCode; unknown fields refused; garbage is a 4xx', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    const code = codeOf(secret);
    for (const body of [
      {},
      { code, backupCode: 'AAAA2222' },
      { code: '12345' },
      { code: 123456 },
      { code, extra: 1 },
    ]) {
      expect((await api(pending).post('/api/auth/two-factor').send(body)).status).toBe(400);
    }
    // validation errors do not use up attempts or cancel anything
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
    await expectGarbageRejected((body) =>
      api(pending)
        .post('/api/auth/two-factor')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('too many wrong codes across pending sessions → 429', async () => {
    const { user, secret } = await userWith2fa();
    const bad = wrong(secret);
    let last = 0;
    for (let i = 0; i < 7; i++) {
      const pending = await passwordLogin(user.email);
      const res = await api(pending).post('/api/auth/two-factor').send({ code: bad });
      last = res.status;
    }
    expect(last).toBe(429);
  });

  it('a user whose 2FA was reset meanwhile gets TWO_FACTOR_CANCELLED', async () => {
    const { user, secret } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEnabledAt: null, twoFactorSecret: null },
    });
    const res = await api(pending)
      .post('/api/auth/two-factor')
      .send({ code: codeOf(secret) });
    expect(res.body.error.code).toBe('TWO_FACTOR_CANCELLED');
  });

  it('a second password login replaces the old pending session', async () => {
    const { user } = await userWith2fa();
    const first = await passwordLogin(user.email);
    const res = await api(first)
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it('login of an account without 2FA is unchanged (user DTO, NEW_LOGIN)', async () => {
    const user = await createUser();
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(user.id);
    expect(res.headers['set-cookie']?.[0]).toContain(`${SESSION_COOKIE}=`);
  });
});

describe('F12 disable', () => {
  it('needs a current code or a backup code; wipes everything; notifies', async () => {
    const { user, secret } = await userWith2fa();
    const { createSession } = await import('../src/lib/sessions');
    const { token } = await createSession(user.id);
    const cookie = `${SESSION_COOKIE}=${token}`;

    const bad = await api(cookie)
      .post('/api/two-factor/disable')
      .send({ code: wrong(secret) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await api(cookie).post('/api/two-factor/disable').send({})).status).toBe(400);

    const ok = await api(cookie)
      .post('/api/two-factor/disable')
      .send({ code: codeOf(secret) });
    expect(ok.status).toBe(204);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after).toMatchObject({
      twoFactorSecret: null,
      twoFactorEnabledAt: null,
      twoFactorLastStep: null,
    });
    expect(await prisma.backupCode.count({ where: { userId: user.id } })).toBe(0);
    const types = (await prisma.notification.findMany({ where: { userId: user.id } })).map(
      (n) => n.type,
    );
    expect(types).toEqual(['TWO_FACTOR_DISABLED']);
    // not enabled any more
    const twice = await api(cookie).post('/api/two-factor/disable').send({ code: '123456' });
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('TWO_FACTOR_NOT_ENABLED');
  });

  it('works with a backup code', async () => {
    const { user } = await userWith2fa();
    const { createSession } = await import('../src/lib/sessions');
    const { token } = await createSession(user.id);
    const res = await api(`${SESSION_COOKIE}=${token}`)
      .post('/api/two-factor/disable')
      .send({ backupCode: 'cccc-4444' });
    expect(res.status).toBe(204);
  });

  it('5 wrong codes in a minute → 429 (even then, the right code is refused until the window ends)', async () => {
    const { user, secret } = await userWith2fa();
    const { createSession } = await import('../src/lib/sessions');
    const { token } = await createSession(user.id);
    const cookie = `${SESSION_COOKIE}=${token}`;
    const bad = wrong(secret);
    for (let i = 0; i < 5; i++) {
      expect((await api(cookie).post('/api/two-factor/disable').send({ code: bad })).status).toBe(
        400,
      );
    }
    const blocked = await api(cookie)
      .post('/api/two-factor/disable')
      .send({ code: codeOf(secret) });
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('a guest gets 401', async () => {
    expect((await api().post('/api/two-factor/disable').send({ code: '123456' })).status).toBe(401);
  });
});

describe('F12 regenerate backup codes', () => {
  it('needs the current TOTP code (a backup code is not enough); cancels the old codes', async () => {
    const { user, secret } = await userWith2fa();
    const { createSession } = await import('../src/lib/sessions');
    const { token } = await createSession(user.id);
    const cookie = `${SESSION_COOKIE}=${token}`;

    expect(
      (await api(cookie).post('/api/two-factor/backup-codes').send({ backupCode: 'AAAA2222' }))
        .status,
    ).toBe(400);
    expect(
      (
        await api(cookie)
          .post('/api/two-factor/backup-codes')
          .send({ code: wrong(secret) })
      ).status,
    ).toBe(400);

    const res = await api(cookie)
      .post('/api/two-factor/backup-codes')
      .send({ code: codeOf(secret) });
    expect(res.status).toBe(200);
    expect(res.body.backupCodes).toHaveLength(10);
    expect(await prisma.backupCode.count({ where: { userId: user.id } })).toBe(10);

    // an old code no longer works
    const pending = await passwordLogin(user.email);
    expect(
      (await api(pending).post('/api/auth/two-factor').send({ backupCode: 'AAAA2222' })).status,
    ).toBe(400);
    // a new one does
    expect(
      (
        await api(pending)
          .post('/api/auth/two-factor')
          .send({ backupCode: res.body.backupCodes[0] })
      ).status,
    ).toBe(200);
    const status = await api(cookie).get('/api/two-factor/status');
    expect(status.body.backupCodesLeft).toBe(9);
  });

  it('refused when 2FA is off', async () => {
    const { cookie } = await loggedInUser();
    expect(
      (await api(cookie).post('/api/two-factor/backup-codes').send({ code: '123456' })).status,
    ).toBe(409);
  });
});

describe('F12 admin reset', () => {
  async function actorCookie(role: Role) {
    const actor = await loggedInUser({ role });
    return actor;
  }

  it.each([
    ['MODERATOR', 'USER', 403],
    ['USER', 'USER', 403],
    ['ADMIN', 'ADMIN', 403],
    ['ADMIN', 'SUPER_ADMIN', 403],
    ['ADMIN', 'USER', 204],
    ['ADMIN', 'MODERATOR', 204],
    ['SUPER_ADMIN', 'ADMIN', 204],
  ] as [Role, Role, number][])('%s resets a %s → %i', async (actorRole, targetRole, status) => {
    const actor = await actorCookie(actorRole);
    const { user: target } = await userWith2fa(targetRole);
    const res = await api(actor.cookie).post(`/api/admin/users/${target.id}/two-factor/reset`);
    expect(res.status).toBe(status);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    if (status === 204) {
      expect(after).toMatchObject({
        twoFactorSecret: null,
        twoFactorEnabledAt: null,
        twoFactorLastStep: null,
      });
      expect(await prisma.backupCode.count({ where: { userId: target.id } })).toBe(0);
      const audit = await prisma.auditLog.findMany({ where: { targetUserId: target.id } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ action: 'TWO_FACTOR_RESET', actorId: actor.user.id });
      const notes = await prisma.notification.findMany({ where: { userId: target.id } });
      expect(notes.map((n) => [n.type, n.actorId])).toEqual([
        ['TWO_FACTOR_RESET_BY_ADMIN', actor.user.id],
      ]);
    } else {
      expect(after.twoFactorEnabledAt).not.toBeNull();
      expect(await prisma.auditLog.count({ where: { targetUserId: target.id } })).toBe(0);
    }
  });

  it('guest 401; unknown id 404; bad id 400; target without 2FA 409', async () => {
    const actor = await actorCookie('ADMIN');
    expect(
      (await api().post(`/api/admin/users/${(await createUser()).id}/two-factor/reset`)).status,
    ).toBe(401);
    const unknown = '00000000-0000-4000-8000-000000000000';
    expect(
      (await api(actor.cookie).post(`/api/admin/users/${unknown}/two-factor/reset`)).status,
    ).toBe(404);
    expect(
      (await api(actor.cookie).post('/api/admin/users/not-a-uuid/two-factor/reset')).status,
    ).toBe(400);
    const plain = await createUser();
    expect(
      (await api(actor.cookie).post(`/api/admin/users/${plain.id}/two-factor/reset`)).status,
    ).toBe(409);
  });

  it('after a reset the user logs in with the password alone', async () => {
    const actor = await actorCookie('ADMIN');
    const { user } = await userWith2fa();
    const pending = await passwordLogin(user.email);
    await api(actor.cookie).post(`/api/admin/users/${user.id}/two-factor/reset`);
    expect(
      (await api(pending).post('/api/auth/two-factor').send({ backupCode: 'AAAA2222' })).status,
    ).toBe(401);
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(res.body.id).toBe(user.id);
  });
});

describe('F12 verifyTwoFactorCode (used by other features)', () => {
  it('accepts a TOTP code once and a backup code once; refuses wrong codes', async () => {
    const { user, secret } = await userWith2fa();
    const code = codeOf(secret);
    expect(await verifyTwoFactorCode(user.id, code)).toBe(true);
    expect(await verifyTwoFactorCode(user.id, code)).toBe(false); // consumed
    expect(await verifyTwoFactorCode(user.id, 'aaaa-2222')).toBe(true);
    expect(await verifyTwoFactorCode(user.id, 'AAAA2222')).toBe(false);
    expect(await verifyTwoFactorCode(user.id, wrong(secret))).toBe(false);
    await forgetStep(user.id);
    expect(await verifyTwoFactorCode(user.id, code)).toBe(true);
  });

  it('is false for a user without 2FA', async () => {
    const user = await createUser();
    expect(await verifyTwoFactorCode(user.id, '123456')).toBe(false);
  });
});
