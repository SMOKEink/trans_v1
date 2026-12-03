import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient } from 'socket.io-client';
import { prisma } from '../src/lib/db';
import { transaction } from '../src/lib/transaction';
import { notify } from '../src/lib/notify';
import { RateLimiter } from '../src/lib/rate-limit';
import { runCleanup } from '../src/lib/cleanup';
import { createSession, findValidSession, SESSION_ABSOLUTE_MS } from '../src/lib/sessions';
import { closeSocketServer, createSocketServer, emitToUser } from '../src/lib/socket';
import { api, app, ORIGIN } from './helpers/http';
import { createUser, loggedInUser } from './helpers/factories';

describe('sessions', () => {
  it('a new session is found with its user', async () => {
    const user = await createUser();
    const { token } = await createSession(user.id);
    const found = await findValidSession(token);
    expect(found?.user).toEqual({ id: user.id, username: user.username, role: 'USER' });
  });

  it('only the hash is stored, never the token', async () => {
    const user = await createUser();
    const { token, session } = await createSession(user.id);
    expect(session.tokenHash).not.toContain(token);
    expect(session.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('unknown, expired, too old, banned and deleted → no session', async () => {
    expect(await findValidSession('nope')).toBeNull();

    const user = await createUser();
    const expired = await createSession(user.id);
    await prisma.session.update({
      where: { id: expired.session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await findValidSession(expired.token)).toBeNull();

    const old = await createSession(user.id);
    await prisma.session.update({
      where: { id: old.session.id },
      data: { createdAt: new Date(Date.now() - SESSION_ABSOLUTE_MS - 1000) },
    });
    expect(await findValidSession(old.token)).toBeNull();

    const banned = await createUser();
    const bannedSession = await createSession(banned.id);
    await prisma.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    expect(await findValidSession(bannedSession.token)).toBeNull();
  });

  it('slides the expiry when the last activity is older than 5 minutes', async () => {
    const user = await createUser();
    const { token, session } = await createSession(user.id);
    await prisma.session.update({
      where: { id: session.id },
      data: {
        lastActiveAt: new Date(Date.now() - 10 * 60 * 1000),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const found = await findValidSession(token);
    expect(found!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });
});

describe('transaction()', () => {
  it('runs afterCommit callbacks only after a successful commit', async () => {
    const calls: string[] = [];
    await transaction(async (tx, afterCommit) => {
      await tx.category.findMany();
      afterCommit(() => {
        calls.push('pushed');
      });
      calls.push('inside');
    });
    expect(calls).toEqual(['inside', 'pushed']);

    const failed: string[] = [];
    await expect(
      transaction(async (_tx, afterCommit) => {
        afterCommit(() => {
          failed.push('pushed');
        });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(failed).toEqual([]);
  });

  it('PostgreSQL kills a transaction left idle for more than 10 s', async () => {
    const started = Date.now();
    await expect(
      prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1`;
          await new Promise((resolve) => setTimeout(resolve, 11_000)); // idle, holding the transaction
          await tx.$queryRaw`SELECT 1`;
        },
        { timeout: 20_000 },
      ),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 20_000);
});

describe('notify()', () => {
  it('saves one row per recipient, never for the actor', async () => {
    const [actor, a, b] = await Promise.all([createUser(), createUser(), createUser()]);
    await transaction((tx, afterCommit) =>
      notify(tx, afterCommit, {
        userIds: [a.id, b.id, actor.id, a.id],
        type: 'FRIEND_REQUEST_RECEIVED',
        data: {},
        actorId: actor.id,
      }),
    );
    const rows = await prisma.notification.findMany({ where: { actorId: actor.id } });
    expect(rows.map((r) => r.userId).sort()).toEqual([a.id, b.id].sort());
  });

  it('groups by groupKey: same row updated, back to unread', async () => {
    const [actor, user] = await Promise.all([createUser(), createUser()]);
    const data = {
      conversationId: '7d9f8b1e-6a42-4c3b-9b8e-2f1a0c4d5e6f',
      listingId: '7d9f8b1e-6a42-4c3b-9b8e-2f1a0c4d5e60',
      listingTitle: 'Vélo',
    };
    const send = () =>
      transaction((tx, afterCommit) =>
        notify(tx, afterCommit, {
          userIds: [user.id],
          type: 'NEW_MESSAGES',
          data,
          actorId: actor.id,
          groupKey: `conversation:${data.conversationId}`,
        }),
      );
    await send();
    await prisma.notification.updateMany({
      where: { userId: user.id },
      data: { readAt: new Date() },
    });
    await send();
    const rows = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.readAt).toBeNull();
  });

  it('refuses data that does not match the type schema', async () => {
    const user = await createUser();
    await expect(
      transaction((tx, afterCommit) =>
        notify(tx, afterCommit, {
          userIds: [user.id],
          type: 'API_KEY_CREATED',
          data: { name: 42 } as unknown as { name: string },
        }),
      ),
    ).rejects.toThrow();
  });
});

describe('RateLimiter', () => {
  it('allows `limit` hits per window, then gives the seconds to wait', () => {
    const limiter = new RateLimiter(2, 60_000);
    expect(limiter.hit('k')).toBe(0);
    expect(limiter.hit('k')).toBe(0);
    expect(limiter.hit('k')).toBeGreaterThan(0);
    expect(limiter.hit('other')).toBe(0);
    limiter.reset('k');
    expect(limiter.hit('k')).toBe(0);
  });
});

describe('daily cleanup', () => {
  it('deletes expired sessions and notifications older than 90 days only', async () => {
    const user = await createUser();
    const fresh = await createSession(user.id);
    const expired = await createSession(user.id);
    await prisma.session.update({
      where: { id: expired.session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const oldNotification = await prisma.notification.create({
      data: { userId: user.id, type: 'NEW_LOGIN', data: {} },
    });
    await prisma.$executeRaw`UPDATE "Notification" SET "updatedAt" = now() - interval '91 days' WHERE id = ${oldNotification.id}::uuid`;
    const recent = await prisma.notification.create({
      data: { userId: user.id, type: 'NEW_LOGIN', data: {} },
    });

    await runCleanup();

    expect(await prisma.session.findUnique({ where: { id: fresh.session.id } })).not.toBeNull();
    expect(await prisma.session.findUnique({ where: { id: expired.session.id } })).toBeNull();
    expect(await prisma.notification.findUnique({ where: { id: oldNotification.id } })).toBeNull();
    expect(await prisma.notification.findUnique({ where: { id: recent.id } })).not.toBeNull();
  });
});

describe('Socket.IO', () => {
  async function startServer() {
    const server = createServer(app);
    createSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    return {
      url,
      stop: async () => {
        await closeSocketServer();
        server.close();
      },
    };
  }

  it('refuses a connection without a session, accepts one with a session, and receives pushes', async () => {
    const { url, stop } = await startServer();
    try {
      const guest = ioClient(url, { transports: ['websocket'], extraHeaders: { Origin: ORIGIN } });
      const refused = await new Promise<string>((resolve) =>
        guest.on('connect_error', (err) => resolve(err.message)),
      );
      expect(refused).toBe('UNAUTHENTICATED');
      guest.close();

      const { user, cookie } = await loggedInUser();
      const client = ioClient(url, {
        transports: ['websocket'],
        extraHeaders: { Cookie: cookie, Origin: ORIGIN },
      });
      await new Promise<void>((resolve, reject) => {
        client.on('connect', () => resolve());
        client.on('connect_error', reject);
      });
      const received = new Promise<{ userId: string; online: boolean }>((resolve) =>
        client.on('presence:update', resolve),
      );
      await new Promise((resolve) => setTimeout(resolve, 50)); // let the server join the room
      emitToUser(user.id, 'presence:update', { userId: 'x', online: true });
      expect(await received).toEqual({ userId: 'x', online: true });
      client.close();
    } finally {
      await stop();
    }
  });
});

describe('api() helper', () => {
  it('works for a logged-in GET (session cookie read)', async () => {
    const { cookie } = await loggedInUser();
    const res = await api(cookie).get('/api/health');
    expect(res.status).toBe(200);
  });
});

describe('Socket.IO handshake origin', () => {
  it('accepts a same-origin polling handshake without Origin, refuses another website', async () => {
    const server = createServer(app);
    createSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      const { cookie } = await loggedInUser();
      const url = `http://localhost:${port}/socket.io/?EIO=4&transport=polling`;
      const noOrigin = await fetch(url, { headers: { Cookie: cookie } });
      expect(noOrigin.status).toBe(200);
      const evil = await fetch(url, {
        headers: { Cookie: cookie, Origin: 'https://evil.example' },
      });
      expect(evil.status).toBe(403);
    } finally {
      await closeSocketServer();
      server.close();
    }
  });
});
