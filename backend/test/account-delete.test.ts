import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { sessionSetCookie } from './helpers/cookies';
import { prisma } from '../src/lib/db';
import { createSession, SESSION_COOKIE } from '../src/lib/sessions';
import { resetAuthRateLimits } from '../src/modules/auth/limits';
import { generate, generateSecret } from '../src/lib/totp';
import { encryptSecret } from '../src/lib/secret-box';

beforeEach(() => resetAuthRateLimits());

// A 42 account with a session (no password, no email).
let counter = 0;
async function fortyTwoUser(overrides: { twoFactor?: boolean } = {}) {
  counter += 1;
  const user = await prisma.user.create({
    data: {
      username: `ft_${counter}_${Date.now() % 100000}`,
      authProvider: 'FORTY_TWO',
      fortyTwoId: 900_000 + counter,
      twoFactorEnabledAt: overrides.twoFactor ? new Date() : null,
    },
  });
  const { token } = await createSession(user.id);
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}

const deleteAccount = (cookie: string | undefined, body: unknown) =>
  api(cookie)
    .delete('/api/account')
    .send(body as object);

describe('F11 DELETE /api/account (email account)', () => {
  it('right password: anonymized, cookie cleared, logged out everywhere, profile 404, email freed', async () => {
    const me = await loggedInUser();
    const bystander = await loggedInUser(); // an unrelated user stays untouched
    await prisma.session.create({
      data: {
        tokenHash: 'b'.repeat(64),
        userId: me.user.id,
        expiresAt: new Date(Date.now() + 100000),
      },
    });
    const res = await deleteAccount(me.cookie, { password: TEST_PASSWORD });
    expect(res.status).toBe(204);
    expect(sessionSetCookie(res)).toMatch(/jotia_session=;/);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row).toMatchObject({ email: null, passwordHash: null });
    expect(row.username).toMatch(/^deleted-/);
    expect(await prisma.session.count({ where: { userId: me.user.id } })).toBe(0);
    expect((await api(me.cookie).get('/api/auth/me')).status).toBe(401);
    expect((await api().get(`/api/users/${me.user.username}`)).status).toBe(404);
    const login = await api()
      .post('/api/auth/login')
      .send({ email: me.user.email, password: TEST_PASSWORD });
    expect(login.status).toBe(401);
    expect((await api(bystander.cookie).get('/api/auth/me')).status).toBe(200);
    // no audit row: this is not a staff action
    expect(await prisma.auditLog.count({ where: { targetUserId: me.user.id } })).toBe(0);
    const again = await api().post('/api/auth/signup').send({
      email: me.user.email,
      username: 'second.life',
      password: 'Valid-pass-123!',
      language: 'FR',
    });
    expect(again.status).toBe(201);
  });

  it('wrong or missing password → 400 and nothing changes; repeated failures → 429', async () => {
    const me = await loggedInUser();
    const wrong = await deleteAccount(me.cookie, { password: 'nope' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toMatchObject({
      code: 'WRONG_PASSWORD',
      fields: { password: 'WRONG_PASSWORD' },
    });
    const missing = await deleteAccount(me.cookie, {});
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields).toEqual({ password: 'REQUIRED' });
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } })).deletedAt,
    ).toBeNull();
    let last = wrong;
    for (let i = 0; i < 10 && last.status !== 429; i++) {
      last = await deleteAccount(me.cookie, { password: 'nope' });
    }
    expect(last.status).toBe(429);
    // even the right password is refused while blocked
    expect((await deleteAccount(me.cookie, { password: TEST_PASSWORD })).status).toBe(429);
  });

  it('garbage bodies → 4xx; unknown fields refused; 401 for guests', async () => {
    const me = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(me.cookie)
        .delete('/api/account')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect((await deleteAccount(me.cookie, { password: TEST_PASSWORD, role: 'x' })).status).toBe(
      400,
    );
    expect((await deleteAccount(undefined, { password: TEST_PASSWORD })).status).toBe(401);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } })).deletedAt,
    ).toBeNull();
  });

  it('a normal admin may delete their own account (their rank is dropped)', async () => {
    const admin = await loggedInUser({ role: 'ADMIN' });
    expect((await deleteAccount(admin.cookie, { password: TEST_PASSWORD })).status).toBe(204);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: admin.user.id } });
    expect(row.role).toBe('USER');
  });

  it('super admins cannot delete themselves through the app (403), even with the right password', async () => {
    const boss = await loggedInUser({ role: 'SUPER_ADMIN' });
    const res = await deleteAccount(boss.cookie, { password: TEST_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CANNOT_DELETE_SUPER_ADMIN');
    const row = await prisma.user.findUniqueOrThrow({ where: { id: boss.user.id } });
    expect(row.deletedAt).toBeNull();
    expect((await api(boss.cookie).get('/api/auth/me')).status).toBe(200);
  });
});

describe('F11 DELETE /api/account (42 account)', () => {
  it('must type the username (any case); a wrong or missing one is a 400', async () => {
    const me = await fortyTwoUser();
    const wrong = await deleteAccount(me.cookie, { confirmUsername: 'someone-else' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toMatchObject({
      code: 'WRONG_CONFIRMATION',
      fields: { confirmUsername: 'WRONG_CONFIRMATION' },
    });
    expect((await deleteAccount(me.cookie, {})).status).toBe(400);
    // a password is useless for a 42 account
    expect((await deleteAccount(me.cookie, { password: TEST_PASSWORD })).status).toBe(400);
    const ok = await deleteAccount(me.cookie, {
      confirmUsername: ` ${me.user.username.toUpperCase()} `,
    });
    expect(ok.status).toBe(204);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } });
    expect(row.fortyTwoId).toBeNull();
    expect(row.deletedAt).not.toBeNull();
  });

  it('with 2FA on: no code → 400 TWO_FACTOR_REQUIRED, wrong code → 400, current code → deleted', async () => {
    const secret = generateSecret();
    const me = await fortyTwoUser({ twoFactor: true });
    await prisma.user.update({
      where: { id: me.user.id },
      data: { twoFactorSecret: encryptSecret(secret) },
    });
    const missing = await deleteAccount(me.cookie, { confirmUsername: me.user.username });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('TWO_FACTOR_REQUIRED');
    const wrongCode = generate(secret) === '000000' ? '111111' : '000000';
    const wrong = await deleteAccount(me.cookie, {
      confirmUsername: me.user.username,
      twoFactorCode: wrongCode,
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } })).deletedAt,
    ).toBeNull();

    const ok = await deleteAccount(me.cookie, {
      confirmUsername: me.user.username,
      twoFactorCode: generate(secret),
    });
    expect(ok.status).toBe(204);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me.user.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.twoFactorSecret).toBeNull();
  });
});

describe('F11 deleted accounts in the staff view', () => {
  it('staff still see the row; every action flag is off', async () => {
    const me = await loggedInUser();
    await createUser();
    await deleteAccount(me.cookie, { password: TEST_PASSWORD });
    const admin = await loggedInUser({ role: 'ADMIN' });
    const detail = await api(admin.cookie).get(`/api/admin/users/${me.user.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.deletedAt).toEqual(expect.any(String));
    expect(detail.body.flags).toMatchObject({
      canEdit: false,
      canBan: false,
      canUnban: false,
      canDelete: false,
      canChangeRole: false,
    });
  });
});
