import { describe, expect, it } from 'vitest';
import type { Test } from 'supertest';
import { ROLES, type Role } from '@jotia/shared';
import { api } from './helpers/http';
import { expectGarbageQueryRejected, expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { prisma } from '../src/lib/db';
import { resetDatabase } from './helpers/db';

// Sends any value (even a bare number) as a JSON body.
const json = (req: Test, body: unknown) =>
  req.set('Content-Type', 'application/json').send(JSON.stringify(body));
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

// A staff member of the given role with a session, and a target of the given role.
const actorOf = (role: Role) => loggedInUser({ role });
const targetOf = (role: Role) => createUser({ role });

describe('F11 GET /api/admin/users', () => {
  it('lists users with filters, search (escaped) and paging; admins see emails, moderators do not', async () => {
    const admin = await actorOf('ADMIN');
    const moderator = await actorOf('MODERATOR');
    const a = await createUser({ username: 'zed_one' });
    await createUser({ username: 'zedxone' });
    const banned = await createUser({ username: 'zbanned' });
    await prisma.user.update({
      where: { id: banned.id },
      data: { bannedAt: new Date(), banReason: 'spam' },
    });

    const asAdmin = await api(admin.cookie).get('/api/admin/users').query({ q: 'ZED_' });
    expect(asAdmin.status).toBe(200);
    // "_" is searched literally: zedXone does not match "zed_"
    expect(asAdmin.body.items.map((u: { username: string }) => u.username)).toEqual(['zed_one']);
    expect(asAdmin.body.items[0]).toMatchObject({ id: a.id, email: a.email, listingsCount: 0 });
    expect(asAdmin.body).toMatchObject({ page: 1, total: 1 });
    expect(asAdmin.body.items[0].passwordHash).toBeUndefined();

    const wildcard = await api(admin.cookie).get('/api/admin/users').query({ q: '%' });
    expect(wildcard.body.items).toHaveLength(0); // % is a letter here, not a wildcard

    const asModerator = await api(moderator.cookie).get('/api/admin/users').query({ q: 'zed_' });
    expect(asModerator.body.items[0].email).toBeNull();

    const onlyBanned = await api(admin.cookie).get('/api/admin/users').query({ status: 'banned' });
    expect(onlyBanned.body.items.map((u: { id: string }) => u.id)).toEqual([banned.id]);
    const mods = await api(admin.cookie).get('/api/admin/users').query({ role: 'MODERATOR' });
    expect(mods.body.items.map((u: { id: string }) => u.id)).toEqual([moderator.user.id]);
    const paged = await api(admin.cookie).get('/api/admin/users').query({ pageSize: 2, page: 2 });
    expect(paged.body.items).toHaveLength(2);
    expect(paged.body.total).toBeGreaterThanOrEqual(5);
  });

  it('shows deleted users under status=deleted', async () => {
    const admin = await actorOf('ADMIN');
    const gone = await createUser();
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    const res = await api(admin.cookie).get('/api/admin/users').query({ status: 'deleted' });
    expect(res.body.items.map((u: { id: string }) => u.id)).toContain(gone.id);
    const active = await api(admin.cookie).get('/api/admin/users').query({ status: 'active' });
    expect(active.body.items.map((u: { id: string }) => u.id)).not.toContain(gone.id);
  });

  it('refuses garbage queries (4xx)', async () => {
    const admin = await actorOf('ADMIN');
    await expectGarbageQueryRejected((query) =>
      api(admin.cookie).get('/api/admin/users').query(query),
    );
    expect((await api(admin.cookie).get('/api/admin/users?role=GOD')).status).toBe(400);
    expect((await api(admin.cookie).get('/api/admin/users?status=x')).status).toBe(400);
  });

  it('401 for guests, 403 for plain users', async () => {
    expect((await api().get('/api/admin/users')).status).toBe(401);
    const user = await actorOf('USER');
    const res = await api(user.cookie).get('/api/admin/users');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('F11 GET /api/admin/users/:id', () => {
  it('returns the detail with counts, recent audit and rank-rule flags', async () => {
    const admin = await actorOf('ADMIN');
    const target = await createUser();
    await prisma.listing.create({
      data: {
        sellerId: target.id,
        title: 't',
        description: 'd',
        price: 1,
        condition: 'GOOD',
        categoryKey: 'sports',
        cityKey: 'rabat',
        status: 'SOLD',
        searchText: 't d',
      },
    });
    await api(admin.cookie).post(`/api/admin/users/${target.id}/ban`).send({ reason: 'spam' });
    const res = await api(admin.cookie).get(`/api/admin/users/${target.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: target.id,
      email: target.email,
      banReason: 'spam',
      listingCounts: { AVAILABLE: 0, RESERVED: 0, SOLD: 1, REMOVED: 0 },
      reportsAgainst: 0,
      flags: {
        canEdit: true,
        canBan: false,
        canUnban: true,
        canChangeRole: true,
        canDelete: true,
        allowedRoles: ['USER', 'MODERATOR'].filter((r) => r !== 'USER'),
      },
    });
    expect(res.body.recentAudit[0]).toMatchObject({
      action: 'USER_BANNED',
      actor: { id: admin.user.id },
      details: { reason: 'spam' },
    });
    expect(res.body.passwordHash).toBeUndefined();
  });

  it('flags follow the rank rule: moderator cannot edit / change role; nobody acts on equal or above', async () => {
    const moderator = await actorOf('MODERATOR');
    const user = await targetOf('USER');
    const moderator2 = await targetOf('MODERATOR');
    const admin = await targetOf('ADMIN');
    const asMod = (id: string) => api(moderator.cookie).get(`/api/admin/users/${id}`);
    expect((await asMod(user.id)).body.flags).toMatchObject({
      canBan: true,
      canEdit: false,
      canChangeRole: false,
      canDelete: false,
    });
    expect((await asMod(moderator2.id)).body.flags).toMatchObject({
      canBan: false,
      canUnban: false,
    });
    expect((await asMod(admin.id)).body.flags.canBan).toBe(false);
    expect((await asMod(admin.id)).body.email).toBeNull();

    const superAdmin = await actorOf('SUPER_ADMIN');
    const asSuper = await api(superAdmin.cookie).get(`/api/admin/users/${admin.id}`);
    expect(asSuper.body.flags.allowedRoles).toEqual(['USER', 'MODERATOR']);
    const onSuper = await api((await actorOf('ADMIN')).cookie).get(
      `/api/admin/users/${superAdmin.user.id}`,
    );
    expect(onSuper.body.flags).toMatchObject({
      canEdit: false,
      canBan: false,
      canChangeRole: false,
      canDelete: false,
      allowedRoles: [],
    });
  });

  it('400 on a bad id, 404 unknown, 401, 403', async () => {
    const admin = await actorOf('ADMIN');
    expect((await api(admin.cookie).get('/api/admin/users/not-a-uuid')).status).toBe(400);
    expect((await api(admin.cookie).get(`/api/admin/users/${UNKNOWN}`)).status).toBe(404);
    expect((await api().get(`/api/admin/users/${UNKNOWN}`)).status).toBe(401);
    const user = await actorOf('USER');
    expect((await api(user.cookie).get(`/api/admin/users/${UNKNOWN}`)).status).toBe(403);
  });
});

// ---- the rank-rule matrix: actor role x target role x action ----

type Action = {
  name: string;
  minRole: Role; // lowest role allowed to call the route at all
  call: (cookie: string, id: string) => ReturnType<ReturnType<typeof api>['post']>;
};
const actions: Action[] = [
  {
    name: 'ban',
    minRole: 'MODERATOR',
    call: (c, id) => api(c).post(`/api/admin/users/${id}/ban`).send({ reason: 'because' }),
  },
  {
    name: 'edit',
    minRole: 'ADMIN',
    call: (c, id) => api(c).patch(`/api/admin/users/${id}`).send({ bio: 'edited' }),
  },
  {
    name: 'role',
    minRole: 'ADMIN',
    call: (c, id) => api(c).post(`/api/admin/users/${id}/role`).send({ role: 'USER' }),
  },
  { name: 'delete', minRole: 'ADMIN', call: (c, id) => api(c).delete(`/api/admin/users/${id}`) },
];
const rank = (r: Role) => ROLES.indexOf(r);

describe('F11 rank-rule matrix (actor role x target role x action)', () => {
  for (const action of actions) {
    for (const actorRole of ROLES) {
      for (const targetRole of ROLES) {
        const routeOpen = rank(actorRole) >= rank(action.minRole);
        const allowed = routeOpen && rank(actorRole) > rank(targetRole);
        // changing someone to USER who already is USER is a 409 (no change), not a success
        const sameRole = action.name === 'role' && targetRole === 'USER';
        const expected =
          !routeOpen || !allowed ? 403 : sameRole ? 409 : action.name === 'delete' ? 204 : 200;
        it(`${action.name}: ${actorRole} on ${targetRole} → ${expected}`, async () => {
          const actor = await actorOf(actorRole);
          const target = await targetOf(targetRole);
          const res = await action.call(actor.cookie, target.id);
          expect(res.status).toBe(expected);
          if (expected === 403) {
            expect(res.body.error.code).toBe('FORBIDDEN');
            // nothing changed, nothing logged
            const row = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
            expect([row.bannedAt, row.deletedAt, row.role, row.bio]).toEqual([
              null,
              null,
              targetRole,
              '',
            ]);
            expect(await prisma.auditLog.count({ where: { targetUserId: target.id } })).toBe(0);
          } else if (expected !== 409) {
            expect(await prisma.auditLog.count({ where: { targetUserId: target.id } })).toBe(1);
          }
        });
      }
    }
  }

  it('nobody can act on themselves or on a super admin through the app', async () => {
    const superA = await actorOf('SUPER_ADMIN');
    const superB = await targetOf('SUPER_ADMIN');
    for (const action of actions) {
      expect((await action.call(superA.cookie, superB.id)).status).toBe(403);
      expect((await action.call(superA.cookie, superA.user.id)).status).toBe(403);
    }
  });
});

describe('F11 POST /api/admin/users/:id/ban and /unban', () => {
  it('bans: reason stored, ALL sessions deleted, audit row, login refused; unban restores', async () => {
    const moderator = await actorOf('MODERATOR');
    const victim = await loggedInUser();
    const second = await prisma.session.count({ where: { userId: victim.user.id } });
    expect(second).toBe(1);

    const res = await api(moderator.cookie)
      .post(`/api/admin/users/${victim.user.id}/ban`)
      .send({ reason: '  Scam attempts  ' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ banReason: 'Scam attempts', flags: { canUnban: true } });
    expect(res.body.bannedAt).toEqual(expect.any(String));
    expect(await prisma.session.count({ where: { userId: victim.user.id } })).toBe(0);
    expect((await api(victim.cookie).get('/api/auth/me')).status).toBe(401);
    const audit = await prisma.auditLog.findMany({ where: { targetUserId: victim.user.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: 'USER_BANNED',
      actorId: moderator.user.id,
      details: { reason: 'Scam attempts' },
    });

    const login = await api().post('/api/auth/login').send({
      email: victim.user.email,
      password: 'password-123!',
    });
    expect(login.status).toBe(403);
    expect(login.body.error).toMatchObject({
      code: 'ACCOUNT_BANNED',
      details: { reason: 'Scam attempts' },
    });

    const again = await api(moderator.cookie)
      .post(`/api/admin/users/${victim.user.id}/ban`)
      .send({ reason: 'again' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_BANNED');

    const unban = await api(moderator.cookie)
      .post(`/api/admin/users/${victim.user.id}/unban`)
      .send({});
    expect(unban.status).toBe(200);
    expect(unban.body).toMatchObject({ bannedAt: null, banReason: null });
    const row = await prisma.auditLog.findMany({
      where: { targetUserId: victim.user.id, action: 'USER_UNBANNED' },
    });
    expect(row[0]!.details).toMatchObject({ previousReason: 'Scam attempts' });
    const again2 = await api(moderator.cookie)
      .post(`/api/admin/users/${victim.user.id}/unban`)
      .send({});
    expect(again2.status).toBe(409);
    expect(again2.body.error.code).toBe('NOT_BANNED');
    const ok = await api().post('/api/auth/login').send({
      email: victim.user.email,
      password: 'password-123!',
    });
    expect(ok.status).toBe(200);
  });

  it('the reason is required (1–500 chars) and unknown fields are refused', async () => {
    const moderator = await actorOf('MODERATOR');
    const victim = await targetOf('USER');
    const url = `/api/admin/users/${victim.id}/ban`;
    for (const body of [
      {},
      { reason: '' },
      { reason: '   ' },
      { reason: 'x'.repeat(501) },
      { reason: 'ok', extra: 1 },
    ]) {
      const res = await api(moderator.cookie).post(url).send(body);
      expect(res.status).toBe(400);
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: victim.id } })).bannedAt).toBeNull();
    await expectGarbageRejected((body) => json(api(moderator.cookie).post(url), body));
  });

  it('401, 404, bad id; deleted users give 404', async () => {
    const moderator = await actorOf('MODERATOR');
    expect((await api().post(`/api/admin/users/${UNKNOWN}/ban`).send({ reason: 'x' })).status).toBe(
      401,
    );
    expect(
      (await api(moderator.cookie).post(`/api/admin/users/${UNKNOWN}/ban`).send({ reason: 'x' }))
        .status,
    ).toBe(404);
    expect((await api(moderator.cookie).post('/api/admin/users/nope/unban').send({})).status).toBe(
      400,
    );
    const gone = await targetOf('USER');
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    expect(
      (await api(moderator.cookie).post(`/api/admin/users/${gone.id}/unban`).send({})).status,
    ).toBe(404);
  });

  it('two bans at the same time: one 200, one 409', async () => {
    const m1 = await actorOf('MODERATOR');
    const m2 = await actorOf('MODERATOR');
    const victim = await targetOf('USER');
    const results = await Promise.all([
      api(m1.cookie).post(`/api/admin/users/${victim.id}/ban`).send({ reason: 'one' }),
      api(m2.cookie).post(`/api/admin/users/${victim.id}/ban`).send({ reason: 'two' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await prisma.auditLog.count({ where: { action: 'USER_BANNED', targetUserId: victim.id } }),
    ).toBe(1);
  });

  it('ban racing a promotion: never ends with a moderator banned by a moderator', async () => {
    for (let i = 0; i < 5; i++) {
      const moderator = await actorOf('MODERATOR');
      const admin = await actorOf('ADMIN');
      const victim = await targetOf('USER');
      const [ban, promote] = await Promise.all([
        api(moderator.cookie).post(`/api/admin/users/${victim.id}/ban`).send({ reason: 'race' }),
        api(admin.cookie).post(`/api/admin/users/${victim.id}/role`).send({ role: 'MODERATOR' }),
      ]);
      expect(promote.status).toBe(200);
      expect([200, 403]).toContain(ban.status);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: victim.id } });
      expect(row.role).toBe('MODERATOR');
      // banned only if the ban won the race (then the target was still a plain user)
      expect(row.bannedAt !== null).toBe(ban.status === 200);
    }
  });
});

describe('F11 PATCH /api/admin/users/:id', () => {
  it('edits username and bio, notifies the user, audits, and removes the avatar file reference', async () => {
    const admin = await actorOf('ADMIN');
    const target = await targetOf('USER');
    await prisma.user.update({ where: { id: target.id }, data: { avatarPath: 'avatars/x.webp' } });
    const res = await api(admin.cookie)
      .patch(`/api/admin/users/${target.id}`)
      .send({ username: ' NewName ', bio: 'Edited by staff', removeAvatar: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      username: 'newname',
      bio: 'Edited by staff',
      avatarUrl: null,
    });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(row).toMatchObject({ username: 'newname', avatarPath: null, email: target.email });
    expect(row.passwordHash).toBe(target.passwordHash);
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: target.id },
    });
    expect(notification).toMatchObject({ type: 'PROFILE_EDITED_BY_STAFF', actorId: admin.user.id });
    expect(notification.data).toEqual({ fields: ['username', 'bio', 'avatar'] });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { targetUserId: target.id } });
    expect(log.action).toBe('USER_EDITED');
    expect(log.details).toMatchObject({
      fields: ['username', 'bio', 'avatar'],
      newUsername: 'newname',
    });
  });

  it('no change → no notification, no audit row', async () => {
    const admin = await actorOf('ADMIN');
    const target = await targetOf('USER');
    const res = await api(admin.cookie).patch(`/api/admin/users/${target.id}`).send({ bio: '' });
    expect(res.status).toBe(200);
    expect(await prisma.notification.count({ where: { userId: target.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { targetUserId: target.id } })).toBe(0);
  });

  it('username taken → 409 and nothing is written; invalid usernames and forbidden fields → 400', async () => {
    const admin = await actorOf('ADMIN');
    const other = await createUser({ username: 'taken.name' });
    const target = await targetOf('USER');
    const url = `/api/admin/users/${target.id}`;
    const taken = await api(admin.cookie).patch(url).send({ username: 'taken.name', bio: 'x' });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({
      code: 'USERNAME_TAKEN',
      fields: { username: 'USERNAME_TAKEN' },
    });
    expect(other.username).toBe('taken.name');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).bio).toBe('');
    expect(await prisma.auditLog.count({ where: { targetUserId: target.id } })).toBe(0);
    for (const body of [
      {},
      { username: 'ab' },
      { username: 'deleted-abc' },
      { username: 'my_admin' },
      { email: 'x@y.ma' },
      { password: 'x' },
      { role: 'ADMIN' },
      { removeAvatar: false },
      { twoFactorSecret: 'x' },
    ]) {
      expect((await api(admin.cookie).patch(url).send(body)).status, JSON.stringify(body)).toBe(
        400,
      );
    }
    await expectGarbageRejected((body) => json(api(admin.cookie).patch(url), body));
  });

  it('401, 404 and unknown id', async () => {
    const admin = await actorOf('ADMIN');
    expect((await api().patch(`/api/admin/users/${UNKNOWN}`).send({ bio: 'x' })).status).toBe(401);
    expect(
      (await api(admin.cookie).patch(`/api/admin/users/${UNKNOWN}`).send({ bio: 'x' })).status,
    ).toBe(404);
  });
});

describe('F11 POST /api/admin/users/:id/role', () => {
  it('changes the role, notifies, audits; the target live session uses the new role at once', async () => {
    const superAdmin = await actorOf('SUPER_ADMIN');
    const target = await loggedInUser();
    expect((await api(target.cookie).get('/api/admin/users')).status).toBe(403);

    const res = await api(superAdmin.cookie)
      .post(`/api/admin/users/${target.user.id}/role`)
      .send({ role: 'ADMIN' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('ADMIN');
    // same session cookie, no new login
    expect((await api(target.cookie).get('/api/admin/users')).status).toBe(200);
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: target.user.id },
    });
    expect(notification).toMatchObject({ type: 'ROLE_CHANGED', data: { role: 'ADMIN' } });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { targetUserId: target.user.id } });
    expect(log).toMatchObject({
      action: 'ROLE_CHANGED',
      details: { oldRole: 'USER', newRole: 'ADMIN' },
    });

    // demotion follows the same rule: an admin cannot demote another admin, a super admin can
    const otherAdmin = await actorOf('ADMIN');
    expect(
      (
        await api(otherAdmin.cookie)
          .post(`/api/admin/users/${target.user.id}/role`)
          .send({ role: 'USER' })
      ).status,
    ).toBe(403);
    const demote = await api(superAdmin.cookie)
      .post(`/api/admin/users/${target.user.id}/role`)
      .send({ role: 'MODERATOR' });
    expect(demote.status).toBe(200);
    expect((await api(target.cookie).get('/api/admin/users')).status).toBe(200); // moderator: list ok
    expect((await api(target.cookie).get('/api/admin/audit')).status).toBe(403);
  });

  it('roles are granted only strictly below the giver: admins cannot create admins or super admins', async () => {
    const admin = await actorOf('ADMIN');
    const target = await targetOf('USER');
    for (const role of ['ADMIN', 'SUPER_ADMIN'] as const) {
      expect(
        (await api(admin.cookie).post(`/api/admin/users/${target.id}/role`).send({ role })).status,
      ).toBe(403);
    }
    expect(
      (
        await api(admin.cookie)
          .post(`/api/admin/users/${target.id}/role`)
          .send({ role: 'MODERATOR' })
      ).status,
    ).toBe(200);
    const superAdmin = await actorOf('SUPER_ADMIN');
    expect(
      (
        await api(superAdmin.cookie)
          .post(`/api/admin/users/${target.id}/role`)
          .send({ role: 'SUPER_ADMIN' })
      ).status,
    ).toBe(403);
  });

  it('same role → 409 ROLE_UNCHANGED; garbage and unknown roles → 400; 404; 401', async () => {
    const admin = await actorOf('ADMIN');
    const target = await targetOf('MODERATOR');
    const url = `/api/admin/users/${target.id}/role`;
    const same = await api(admin.cookie).post(url).send({ role: 'MODERATOR' });
    expect(same.status).toBe(409);
    expect(same.body.error.code).toBe('ROLE_UNCHANGED');
    expect((await api(admin.cookie).post(url).send({ role: 'GOD' })).status).toBe(400);
    expect((await api(admin.cookie).post(url).send({ role: 'USER', extra: 1 })).status).toBe(400);
    await expectGarbageRejected((body) => json(api(admin.cookie).post(url), body));
    expect(
      (await api(admin.cookie).post(`/api/admin/users/${UNKNOWN}/role`).send({ role: 'USER' }))
        .status,
    ).toBe(404);
    expect((await api().post(url).send({ role: 'USER' })).status).toBe(401);
  });

  it('two role changes at once: both consistent, the audit log matches the final role', async () => {
    const superAdmin = await actorOf('SUPER_ADMIN');
    const target = await targetOf('USER');
    const url = `/api/admin/users/${target.id}/role`;
    const results = await Promise.all([
      api(superAdmin.cookie).post(url).send({ role: 'MODERATOR' }),
      api(superAdmin.cookie).post(url).send({ role: 'ADMIN' }),
    ]);
    // each one starts from the role it checked: one wins, the other gets 409
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    const logs = await prisma.auditLog.findMany({ where: { targetUserId: target.id } });
    expect(logs).toHaveLength(1);
    expect((logs[0]!.details as { newRole: string }).newRole).toBe(row.role);
  });
});

describe('F11 GET /api/admin/audit', () => {
  it('lists newest first with filters; deleted users show without a name; admins only', async () => {
    await resetDatabase();
    const admin = await actorOf('ADMIN');
    const moderator = await actorOf('MODERATOR');
    const a = await targetOf('USER');
    const b = await targetOf('USER');
    await api(moderator.cookie).post(`/api/admin/users/${a.id}/ban`).send({ reason: 'one' });
    await api(admin.cookie).post(`/api/admin/users/${b.id}/ban`).send({ reason: 'two' });
    await api(admin.cookie).delete(`/api/admin/users/${a.id}`);

    const all = await api(admin.cookie).get('/api/admin/audit');
    expect(all.status).toBe(200);
    expect(all.body.items.map((e: { action: string }) => e.action)).toEqual([
      'USER_DELETED',
      'USER_BANNED',
      'USER_BANNED',
    ]);
    expect(all.body.items[0].target).toEqual({ id: a.id, username: null });
    expect(all.body.items[1].target).toEqual({ id: b.id, username: b.username });
    expect(all.body.items[1].actor).toEqual({ id: admin.user.id, username: admin.user.username });
    expect(all.body.total).toBe(3);

    const byActor = await api(admin.cookie)
      .get('/api/admin/audit')
      .query({ actorId: moderator.user.id });
    expect(byActor.body.items).toHaveLength(1);
    const byTarget = await api(admin.cookie).get('/api/admin/audit').query({ targetUserId: b.id });
    expect(byTarget.body.items).toHaveLength(1);
    const byAction = await api(admin.cookie)
      .get('/api/admin/audit')
      .query({ action: 'USER_DELETED' });
    expect(byAction.body.items).toHaveLength(1);
    const paged = await api(admin.cookie).get('/api/admin/audit').query({ pageSize: 1, page: 3 });
    expect(paged.body.items).toHaveLength(1);

    expect((await api(moderator.cookie).get('/api/admin/audit')).status).toBe(403);
    expect((await api().get('/api/admin/audit')).status).toBe(401);
  });

  it('garbage queries are 4xx', async () => {
    const admin = await actorOf('ADMIN');
    await expectGarbageQueryRejected((query) =>
      api(admin.cookie).get('/api/admin/audit').query(query),
    );
    expect((await api(admin.cookie).get('/api/admin/audit?actorId=nope')).status).toBe(400);
  });
});

describe('F11 DELETE /api/admin/users/:id', () => {
  it('anonymizes, audits without the old name, 404 afterwards', async () => {
    const admin = await actorOf('ADMIN');
    const target = await loggedInUser();
    const res = await api(admin.cookie).delete(`/api/admin/users/${target.user.id}`);
    expect(res.status).toBe(204);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.username).toMatch(/^deleted-[0-9a-f]{12}$/);
    expect(row.email).toBeNull();
    expect((await api(target.cookie).get('/api/auth/me')).status).toBe(401);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { targetUserId: target.user.id } });
    expect(log).toMatchObject({ action: 'USER_DELETED', actorId: admin.user.id });
    expect(JSON.stringify(log.details)).not.toContain(target.user.username);
    expect((await api(admin.cookie).delete(`/api/admin/users/${target.user.id}`)).status).toBe(404);
    expect(
      (await api(admin.cookie).patch(`/api/admin/users/${target.user.id}`).send({ bio: 'x' }))
        .status,
    ).toBe(404);
    expect(
      (await api(admin.cookie).post(`/api/admin/users/${target.user.id}/ban`).send({ reason: 'x' }))
        .status,
    ).toBe(404);
  });

  it('404 unknown, 400 bad id, 401', async () => {
    const admin = await actorOf('ADMIN');
    expect((await api(admin.cookie).delete(`/api/admin/users/${UNKNOWN}`)).status).toBe(404);
    expect((await api(admin.cookie).delete('/api/admin/users/x')).status).toBe(400);
    expect((await api().delete(`/api/admin/users/${UNKNOWN}`)).status).toBe(401);
  });
});
