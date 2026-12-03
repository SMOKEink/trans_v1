import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/db';
import { chatPair, say } from './helpers/chat';
import { resetDatabase } from './helpers/db';
import { createUser, loggedInUser } from './helpers/factories';
import { api } from './helpers/http';

beforeEach(() => resetDatabase());

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

// Notification rows created directly (the routes under test only read / change them).
async function give(userId: string, n: number, extra: { actorId?: string } = {}) {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const row = await prisma.notification.create({
      data: {
        userId,
        type: 'FRIEND_REQUEST_RECEIVED',
        data: {},
        actorId: extra.actorId ?? null,
        updatedAt: new Date(Date.now() - (n - i) * 1000), // later = newer
      },
    });
    ids.push(row.id);
  }
  return ids;
}

describe('F10 GET /api/notifications', () => {
  it('lists my notifications, newest updatedAt first, paginated, own only', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const ids = await give(me.user.id, 3);
    await give(other.user.id, 2);
    const res = await api(me.cookie).get('/api/notifications?page=1&pageSize=2');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.items.map((n: { id: string }) => n.id)).toEqual([ids[2], ids[1]]);
    const page2 = await api(me.cookie).get('/api/notifications?page=2&pageSize=2');
    expect(page2.body.items.map((n: { id: string }) => n.id)).toEqual([ids[0]]);
  });

  it('shows the actor, never an email; a deleted actor is marked deleted without a name', async () => {
    const me = await loggedInUser();
    const actor = await createUser();
    const gone = await createUser();
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    await give(me.user.id, 1, { actorId: actor.id });
    await give(me.user.id, 1, { actorId: gone.id });
    const res = await api(me.cookie).get('/api/notifications');
    const [deleted, normal] = res.body.items;
    expect(normal.actor).toMatchObject({ id: actor.id, username: actor.username, deleted: false });
    expect(deleted.actor).toMatchObject({
      id: gone.id,
      username: '',
      deleted: true,
      avatarUrl: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('@');
  });

  it('401 for a guest; garbage query → 4xx', async () => {
    expect((await api().get('/api/notifications')).status).toBe(401);
    const { cookie } = await loggedInUser();
    expect((await api(cookie).get('/api/notifications?page=0')).status).toBe(400);
    expect((await api(cookie).get('/api/notifications?pageSize=500')).status).toBe(400);
    expect((await api(cookie).get('/api/notifications?foo=1')).status).toBe(400);
  });

  it('adds the unread count to NEW_MESSAGES in ONE batch (several conversations)', async () => {
    const a = await chatPair();
    await say(a.buyer.cookie, a.conversationId, 'x');
    await say(a.buyer.cookie, a.conversationId, 'y');
    const res = await api(a.seller.cookie).get('/api/notifications');
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].count).toBe(2);
    expect(res.body.items[0].data.conversationId).toBe(a.conversationId);
  });
});

describe('F10 GET /api/notifications/unread-count', () => {
  it('counts unread rows only, own only', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const ids = await give(me.user.id, 3);
    await give(other.user.id, 5);
    await prisma.notification.update({ where: { id: ids[0]! }, data: { readAt: new Date() } });
    const res = await api(me.cookie).get('/api/notifications/unread-count');
    expect(res.body).toEqual({ count: 2 });
  });

  it('401 for a guest', async () => {
    expect((await api().get('/api/notifications/unread-count')).status).toBe(401);
  });
});

describe('F10 POST /api/notifications/:id/read', () => {
  it('marks one read (204), idempotent, others untouched', async () => {
    const me = await loggedInUser();
    const [first, second] = await give(me.user.id, 2);
    expect((await api(me.cookie).post(`/api/notifications/${first}/read`)).status).toBe(204);
    expect((await api(me.cookie).post(`/api/notifications/${first}/read`)).status).toBe(204);
    const rows = await prisma.notification.findMany({ where: { userId: me.user.id } });
    expect(rows.find((r) => r.id === first)!.readAt).not.toBeNull();
    expect(rows.find((r) => r.id === second)!.readAt).toBeNull();
  });

  it("someone else's / unknown id → 404 and nothing changes; garbage id → 400; guest → 401", async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const [theirs] = await give(other.user.id, 1);
    expect((await api(me.cookie).post(`/api/notifications/${theirs}/read`)).status).toBe(404);
    expect((await api(me.cookie).post(`/api/notifications/${UNKNOWN_ID}/read`)).status).toBe(404);
    expect((await api(me.cookie).post('/api/notifications/not-an-id/read')).status).toBe(400);
    expect((await api().post(`/api/notifications/${theirs}/read`)).status).toBe(401);
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: theirs! } })).readAt,
    ).toBeNull();
  });
});

describe('F10 POST /api/notifications/read-all', () => {
  it('marks all MY notifications read, not other people’s', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    await give(me.user.id, 3);
    await give(other.user.id, 2);
    expect((await api(me.cookie).post('/api/notifications/read-all')).status).toBe(204);
    expect(await prisma.notification.count({ where: { userId: me.user.id, readAt: null } })).toBe(
      0,
    );
    expect(
      await prisma.notification.count({ where: { userId: other.user.id, readAt: null } }),
    ).toBe(2);
    expect((await api().post('/api/notifications/read-all')).status).toBe(401);
  });
});

describe('F10 DELETE /api/notifications/:id', () => {
  it('deletes my notification (204); a second time and someone else’s → 404', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const [mine] = await give(me.user.id, 1);
    const [theirs] = await give(other.user.id, 1);
    expect((await api(me.cookie).delete(`/api/notifications/${theirs}`)).status).toBe(404);
    expect(await prisma.notification.count({ where: { id: theirs! } })).toBe(1);
    expect((await api(me.cookie).delete(`/api/notifications/${mine}`)).status).toBe(204);
    expect((await api(me.cookie).delete(`/api/notifications/${mine}`)).status).toBe(404);
    expect((await api().delete(`/api/notifications/${mine}`)).status).toBe(401);
  });

  it('garbage id → clean 4xx', async () => {
    const { cookie } = await loggedInUser();
    expect((await api(cookie).delete('/api/notifications/xyz')).status).toBe(400);
  });
});
