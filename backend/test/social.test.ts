import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/db';
import { isBlockedEitherWay } from '../src/modules/social/service';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { loggedInUser } from './helpers/factories';
import { resetDatabase } from './helpers/db';

// Tests count rows of whole tables, so each test starts from an empty database.
beforeEach(() => resetDatabase());

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

const friendRows = () => prisma.friendship.findMany();
const notificationsOf = (userId: string) => prisma.notification.findMany({ where: { userId } });

async function makeFriends() {
  const a = await loggedInUser();
  const b = await loggedInUser();
  await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
  await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`);
  return { a, b };
}

describe('F04 POST /api/friends/requests', () => {
  it('creates ONE sorted pending row and notifies the receiver', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const res = await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ status: 'REQUEST_SENT' });
    const row = await prisma.friendship.findFirstOrThrow({
      where: { requesterId: a.user.id },
    });
    expect(row.userLowId < row.userHighId).toBe(true);
    expect([row.userLowId, row.userHighId].sort()).toEqual([a.user.id, b.user.id].sort());
    expect(row.status).toBe('PENDING');
    const notifications = await notificationsOf(b.user.id);
    expect(notifications.map((n) => [n.type, n.actorId])).toEqual([
      ['FRIEND_REQUEST_RECEIVED', a.user.id],
    ]);
  });

  it('refuses garbage with a clean 4xx', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/friends/requests')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('401 for a guest', async () => {
    const res = await api().post('/api/friends/requests').send({ userId: UNKNOWN_ID });
    expect(res.status).toBe(401);
  });

  it('self → 400, unknown → 404, banned / deleted → 404', async () => {
    const a = await loggedInUser();
    const banned = await loggedInUser();
    const deleted = await loggedInUser();
    await prisma.user.update({ where: { id: banned.user.id }, data: { bannedAt: new Date() } });
    await prisma.user.update({ where: { id: deleted.user.id }, data: { deletedAt: new Date() } });
    const send = (userId: string) => api(a.cookie).post('/api/friends/requests').send({ userId });
    expect((await send(a.user.id)).status).toBe(400);
    expect((await send(a.user.id)).body.error.code).toBe('CANNOT_TARGET_SELF');
    expect((await send(UNKNOWN_ID)).status).toBe(404);
    expect((await send(banned.user.id)).status).toBe(404);
    expect((await send(deleted.user.id)).status).toBe(404);
  });

  it('twice → 409 REQUEST_ALREADY_SENT; already friends → 409 ALREADY_FRIENDS', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const send = () => api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    await send();
    const again = await send();
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REQUEST_ALREADY_SENT');
    await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`);
    const friends = await send();
    expect(friends.status).toBe(409);
    expect(friends.body.error.code).toBe('ALREADY_FRIENDS');
  });

  it('a request to someone who already asked me makes us friends', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    const res = await api(b.cookie).post('/api/friends/requests').send({ userId: a.user.id });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ status: 'FRIENDS' });
    const rows = await friendRows();
    expect(rows.filter((r) => r.status === 'ACCEPTED')).toHaveLength(1);
    expect((await notificationsOf(a.user.id)).map((n) => n.type)).toEqual([
      'FRIEND_REQUEST_ACCEPTED',
    ]);
  });

  it('A→B and B→A at the same moment: one row, friends, never two rows', async () => {
    for (let round = 0; round < 5; round++) {
      const a = await loggedInUser();
      const b = await loggedInUser();
      const [r1, r2] = await Promise.all([
        api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id }),
        api(b.cookie).post('/api/friends/requests').send({ userId: a.user.id }),
      ]);
      expect([r1.status, r2.status].every((s) => s === 201)).toBe(true);
      const rows = await prisma.friendship.findMany({
        where: { userLowId: { in: [a.user.id, b.user.id] } },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('ACCEPTED');
    }
  });

  it('the same request sent twice together: one 201 and one 409, one row', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const send = () => api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.friendship.count({ where: { requesterId: a.user.id } })).toBe(1);
  });
});

describe('F04 accept / decline / cancel', () => {
  it('accept: only the receiver, becomes ACCEPTED, notifies the requester', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });

    // The requester cannot accept their own request.
    expect((await api(a.cookie).post(`/api/friends/requests/${b.user.id}/accept`)).status).toBe(
      404,
    );
    const res = await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`);
    expect(res.status).toBe(204);
    const row = await prisma.friendship.findFirstOrThrow({ where: { requesterId: a.user.id } });
    expect(row.status).toBe('ACCEPTED');
    expect(row.respondedAt).not.toBeNull();
    expect((await notificationsOf(a.user.id)).map((n) => n.type)).toEqual([
      'FRIEND_REQUEST_ACCEPTED',
    ]);
    // Accepting again: nothing pending any more.
    expect((await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`)).status).toBe(
      404,
    );
  });

  it('accept: 401, bad id → 400, unknown → 404; two clicks together → one winner', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    expect((await api().post(`/api/friends/requests/${a.user.id}/accept`)).status).toBe(401);
    expect((await api(b.cookie).post('/api/friends/requests/not-a-uuid/accept')).status).toBe(400);
    expect((await api(b.cookie).post(`/api/friends/requests/${UNKNOWN_ID}/accept`)).status).toBe(
      404,
    );
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    const results = await Promise.all([
      api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`),
      api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
    expect(await notificationsOf(a.user.id)).toHaveLength(1);
  });

  it('decline deletes the row and creates NO notification', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    const before = await prisma.notification.count();
    expect((await api(a.cookie).post(`/api/friends/requests/${b.user.id}/decline`)).status).toBe(
      404,
    ); // the requester cannot "decline"
    expect((await api(b.cookie).post(`/api/friends/requests/${a.user.id}/decline`)).status).toBe(
      204,
    );
    expect(await friendRows()).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(before);
    expect((await api(b.cookie).post(`/api/friends/requests/${a.user.id}/decline`)).status).toBe(
      404,
    );
  });

  it('cancel: the requester removes their own pending request, no notification', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    const before = await prisma.notification.count();
    expect((await api(b.cookie).delete(`/api/friends/requests/${a.user.id}`)).status).toBe(404);
    expect((await api(a.cookie).delete(`/api/friends/requests/${b.user.id}`)).status).toBe(204);
    expect(await friendRows()).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(before);
    expect((await api().delete(`/api/friends/requests/${b.user.id}`)).status).toBe(401);
  });
});

describe('F04 remove friend + lists', () => {
  it('DELETE /api/friends/:id removes the row and notifies the removed person', async () => {
    const { a, b } = await makeFriends();
    expect((await api().delete(`/api/friends/${b.user.id}`)).status).toBe(401);
    expect((await api(a.cookie).delete('/api/friends/xyz')).status).toBe(400);
    expect((await api(a.cookie).delete(`/api/friends/${UNKNOWN_ID}`)).status).toBe(404);
    const res = await api(a.cookie).delete(`/api/friends/${b.user.id}`);
    expect(res.status).toBe(204);
    expect(await friendRows()).toHaveLength(0);
    expect((await notificationsOf(b.user.id)).map((n) => [n.type, n.actorId])).toContainEqual([
      'FRIEND_REMOVED',
      a.user.id,
    ]);
    // Already removed → 404
    expect((await api(a.cookie).delete(`/api/friends/${b.user.id}`)).status).toBe(404);
  });

  it('GET /api/friends: friends (with online), incoming, outgoing; hides banned users', async () => {
    const { a, b } = await makeFriends();
    const c = await loggedInUser();
    const d = await loggedInUser();
    const e = await loggedInUser();
    await api(c.cookie).post('/api/friends/requests').send({ userId: a.user.id });
    await api(a.cookie).post('/api/friends/requests').send({ userId: d.user.id });
    await api(e.cookie).post('/api/friends/requests').send({ userId: a.user.id });
    await prisma.user.update({ where: { id: e.user.id }, data: { bannedAt: new Date() } });

    const res = await api(a.cookie).get('/api/friends');
    expect(res.status).toBe(200);
    expect(res.body.friends).toHaveLength(1);
    expect(res.body.friends[0]).toMatchObject({
      user: { id: b.user.id, username: b.user.username, avatarUrl: null },
      online: false,
    });
    expect(res.body.friends[0].user.email).toBeUndefined();
    expect(res.body.incoming.map((r: { user: { id: string } }) => r.user.id)).toEqual([c.user.id]);
    expect(res.body.outgoing.map((r: { user: { id: string } }) => r.user.id)).toEqual([d.user.id]);
    expect((await api().get('/api/friends')).status).toBe(401);
  });
});

describe('F04 GET /api/friends/relation/:userId', () => {
  it('answers every state', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const relation = async (cookie: string, id: string) =>
      (await api(cookie).get(`/api/friends/relation/${id}`)).body;

    expect(await relation(me.cookie, me.user.id)).toEqual({ status: 'SELF' });
    expect(await relation(me.cookie, other.user.id)).toEqual({ status: 'NONE' });
    await api(me.cookie).post('/api/friends/requests').send({ userId: other.user.id });
    expect(await relation(me.cookie, other.user.id)).toEqual({ status: 'REQUEST_SENT' });
    expect(await relation(other.cookie, me.user.id)).toEqual({ status: 'REQUEST_RECEIVED' });
    await api(other.cookie).post(`/api/friends/requests/${me.user.id}/accept`);
    expect(await relation(me.cookie, other.user.id)).toEqual({ status: 'FRIENDS', online: false });
    await api(me.cookie).post('/api/blocks').send({ userId: other.user.id });
    expect(await relation(me.cookie, other.user.id)).toEqual({ status: 'BLOCKED' });
    // They blocked-by-me: for THEM it looks like nothing happened.
    expect(await relation(other.cookie, me.user.id)).toEqual({ status: 'NONE' });
  });

  it('401, 400 and 404', async () => {
    const me = await loggedInUser();
    expect((await api().get(`/api/friends/relation/${UNKNOWN_ID}`)).status).toBe(401);
    expect((await api(me.cookie).get('/api/friends/relation/abc')).status).toBe(400);
    expect((await api(me.cookie).get(`/api/friends/relation/${UNKNOWN_ID}`)).status).toBe(404);
  });
});

describe('F04 GET /api/friends/of/:username', () => {
  it('visible to the owner and to their friends only; 404 for everybody else', async () => {
    const { a, b } = await makeFriends();
    const c = await loggedInUser();
    await api(b.cookie).post('/api/friends/requests').send({ userId: c.user.id });
    await api(c.cookie).post(`/api/friends/requests/${b.user.id}/accept`);
    const stranger = await loggedInUser();

    // b's friends: a and c. a is b's friend → allowed.
    const asFriend = await api(a.cookie).get(`/api/friends/of/${b.user.username}`);
    expect(asFriend.status).toBe(200);
    expect(asFriend.body.friends.map((f: { id: string }) => f.id).sort()).toEqual(
      [a.user.id, c.user.id].sort(),
    );
    expect(asFriend.body.friends[0].online).toBeUndefined();
    const asOwner = await api(b.cookie).get(`/api/friends/of/${b.user.username}`);
    expect(asOwner.status).toBe(200);

    expect((await api(stranger.cookie).get(`/api/friends/of/${b.user.username}`)).status).toBe(404);
    expect((await api().get(`/api/friends/of/${b.user.username}`)).status).toBe(401);
    expect((await api(a.cookie).get('/api/friends/of/nobody-here')).status).toBe(404);
    expect((await api(a.cookie).get('/api/friends/of/bad%20name!')).status).toBe(400);
  });
});

describe('F04 blocks', () => {
  it('block deletes friendship, creates NO notification, then their request looks like "unknown user"', async () => {
    const { a, b } = await makeFriends();
    const before = await prisma.notification.count();
    const res = await api(a.cookie).post('/api/blocks').send({ userId: b.user.id });
    expect(res.status).toBe(201);
    expect(await friendRows()).toHaveLength(0);
    expect(await prisma.block.count({ where: { blockerId: a.user.id } })).toBe(1);
    expect(await prisma.notification.count()).toBe(before);

    const blockedAttempt = await api(b.cookie)
      .post('/api/friends/requests')
      .send({ userId: a.user.id });
    const unknownAttempt = await api(b.cookie)
      .post('/api/friends/requests')
      .send({ userId: UNKNOWN_ID });
    expect(blockedAttempt.status).toBe(404);
    expect(blockedAttempt.body).toEqual(unknownAttempt.body);
    // And the blocker cannot send one either.
    expect(
      (await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id })).status,
    ).toBe(404);
    expect(await isBlockedEitherWay(a.user.id, b.user.id)).toBe(true);
    expect(await isBlockedEitherWay(b.user.id, a.user.id)).toBe(true);
  });

  it('block also deletes a pending request, in both directions', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    await api(b.cookie).post('/api/blocks').send({ userId: a.user.id });
    expect(await friendRows()).toHaveLength(0);

    const c = await loggedInUser();
    await api(c.cookie).post('/api/friends/requests').send({ userId: a.user.id });
    await api(c.cookie).post('/api/blocks').send({ userId: a.user.id });
    expect(await friendRows()).toHaveLength(0);
  });

  it('is idempotent; unblock does not restore the friendship; list shows who I blocked', async () => {
    const { a, b } = await makeFriends();
    expect((await api(a.cookie).post('/api/blocks').send({ userId: b.user.id })).status).toBe(201);
    expect((await api(a.cookie).post('/api/blocks').send({ userId: b.user.id })).status).toBe(201);
    expect(await prisma.block.count()).toBe(1);

    const list = await api(a.cookie).get('/api/blocks');
    expect(list.status).toBe(200);
    expect(list.body.blocks).toHaveLength(1);
    expect(list.body.blocks[0].user).toMatchObject({ id: b.user.id });
    // B sees nothing about it.
    expect((await api(b.cookie).get('/api/blocks')).body.blocks).toHaveLength(0);

    expect((await api(a.cookie).delete(`/api/blocks/${b.user.id}`)).status).toBe(204);
    expect(await prisma.block.count()).toBe(0);
    expect(await friendRows()).toHaveLength(0);
    expect((await api(a.cookie).delete(`/api/blocks/${b.user.id}`)).status).toBe(204);
    // Requests work again.
    expect(
      (await api(b.cookie).post('/api/friends/requests').send({ userId: a.user.id })).status,
    ).toBe(201);
  });

  it('garbage → 4xx, 401, self → 400, unknown → 404, two blocks together → one row', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(a.cookie)
        .post('/api/blocks')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect((await api().post('/api/blocks').send({ userId: b.user.id })).status).toBe(401);
    expect((await api().get('/api/blocks')).status).toBe(401);
    expect((await api(a.cookie).post('/api/blocks').send({ userId: a.user.id })).status).toBe(400);
    expect((await api(a.cookie).post('/api/blocks').send({ userId: UNKNOWN_ID })).status).toBe(404);
    expect((await api(a.cookie).delete('/api/blocks/zzz')).status).toBe(400);
    const results = await Promise.all([
      api(a.cookie).post('/api/blocks').send({ userId: b.user.id }),
      api(a.cookie).post('/api/blocks').send({ userId: b.user.id }),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(await prisma.block.count({ where: { blockerId: a.user.id } })).toBe(1);
  });
});
