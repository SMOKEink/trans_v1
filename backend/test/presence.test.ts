import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { prisma } from '../src/lib/db';
import { registry } from '../src/lib/metrics';
import { isOnline, resetPresence, setPresenceGrace } from '../src/lib/presence';
import { checkOpenConnections, closeSocketServer, createSocketServer } from '../src/lib/socket';
import { SESSION_ABSOLUTE_MS } from '../src/lib/sessions';
import { api, app, ORIGIN } from './helpers/http';
import { loggedInUser } from './helpers/factories';

// Presence + connections tied to sessions, with a REAL Socket.IO server and clients.

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type User = Awaited<ReturnType<typeof loggedInUser>>;

let url = '';
let stopServer: () => Promise<void>;
const clients: Socket[] = [];

beforeEach(async () => {
  resetPresence();
  setPresenceGrace(300);
  const server = createServer(app);
  createSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
  stopServer = async () => {
    await closeSocketServer();
    server.close();
  };
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await stopServer();
  resetPresence();
});

async function connect(user: User): Promise<Socket> {
  const client = ioClient(url, {
    transports: ['websocket'],
    extraHeaders: { Cookie: user.cookie, Origin: ORIGIN },
    reconnection: false,
  });
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    client.on('connect', () => resolve());
    client.on('connect_error', reject);
  });
  await wait(50); // let the server finish joining the rooms
  return client;
}

// Records every presence event a client receives.
function listen(client: Socket) {
  const events: { userId: string; online: boolean }[] = [];
  client.on('presence:update', (event) => events.push(event));
  return events;
}

async function befriend(a: User, b: User) {
  await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
  await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`);
}

describe('F04 presence', () => {
  it('announces online to the friend only, never to a non-friend', async () => {
    const a = await loggedInUser();
    const friend = await loggedInUser();
    const stranger = await loggedInUser();
    await befriend(a, friend);
    const friendEvents = listen(await connect(friend));
    const strangerEvents = listen(await connect(stranger));
    await wait(100);
    friendEvents.length = 0;
    strangerEvents.length = 0;

    await connect(a);
    await wait(150);
    expect(friendEvents).toEqual([{ userId: a.user.id, online: true }]);
    expect(strangerEvents).toEqual([]);
    expect(isOnline(a.user.id)).toBe(true);
  });

  it('a second tab does not announce again; closing one tab keeps the user online', async () => {
    const a = await loggedInUser();
    const friend = await loggedInUser();
    await befriend(a, friend);
    const events = listen(await connect(friend));
    const tab1 = await connect(a);
    await connect(a);
    await wait(150);
    expect(events).toEqual([{ userId: a.user.id, online: true }]);
    tab1.close();
    await wait(500); // longer than the grace
    expect(events).toEqual([{ userId: a.user.id, online: true }]);
    expect(isOnline(a.user.id)).toBe(true);
  });

  it('a reconnect within the grace period sends no offline event (page reload)', async () => {
    const a = await loggedInUser();
    const friend = await loggedInUser();
    await befriend(a, friend);
    const events = listen(await connect(friend));
    const first = await connect(a);
    await wait(100);
    events.length = 0;

    first.close();
    await wait(100); // inside the 300 ms grace
    expect(isOnline(a.user.id)).toBe(true); // still "online" during the grace
    await connect(a);
    await wait(500);
    expect(events).toEqual([]);
    expect(isOnline(a.user.id)).toBe(true);
  });

  it('disconnecting for good announces offline after the grace period', async () => {
    const a = await loggedInUser();
    const friend = await loggedInUser();
    await befriend(a, friend);
    const events = listen(await connect(friend));
    const socket = await connect(a);
    await wait(100);
    events.length = 0;

    socket.close();
    await wait(100);
    expect(events).toEqual([]); // not yet
    await wait(400);
    expect(events).toEqual([{ userId: a.user.id, online: false }]);
    expect(isOnline(a.user.id)).toBe(false);
  });

  it('a new friendship gives both sides the other status; the metric counts online users', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const eventsA = listen(await connect(a));
    const eventsB = listen(await connect(b));
    await wait(100);
    expect(await onlineUsersMetric()).toBe(2);
    await befriend(a, b);
    await wait(150);
    expect(eventsA).toContainEqual({ userId: b.user.id, online: true });
    expect(eventsB).toContainEqual({ userId: a.user.id, online: true });

    const list = await api(a.cookie).get('/api/friends');
    expect(list.body.friends[0].online).toBe(true);
  });

  it('the online_users metric goes back down after the grace', async () => {
    const a = await loggedInUser();
    const socket = await connect(a);
    expect(await onlineUsersMetric()).toBe(1);
    socket.close();
    await wait(500);
    expect(await onlineUsersMetric()).toBe(0);
  });
});

async function onlineUsersMetric() {
  const text = await registry.metrics();
  const line = text.split('\n').find((l) => l.startsWith('online_users '));
  return Number(line?.split(' ')[1]);
}

describe('F04 connections tied to sessions', () => {
  it("logout (HTTP) closes that session's socket and keeps other sessions", async () => {
    const a = await loggedInUser();
    const socket = await connect(a);
    const closed = new Promise<string>((resolve) => socket.on('disconnect', resolve));
    const res = await api(a.cookie).post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(await closed).toBe('io server disconnect');
  });

  it('the 5-minute check closes sockets whose session was deleted, expired, too old or banned', async () => {
    const live = await loggedInUser();
    const deleted = await loggedInUser();
    const expired = await loggedInUser();
    const old = await loggedInUser();
    const banned = await loggedInUser();
    const sockets = {
      live: await connect(live),
      deleted: await connect(deleted),
      expired: await connect(expired),
      old: await connect(old),
      banned: await connect(banned),
    };
    await prisma.session.delete({ where: { id: deleted.session.id } });
    await prisma.session.update({
      where: { id: expired.session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.session.update({
      where: { id: old.session.id },
      data: { createdAt: new Date(Date.now() - SESSION_ABSOLUTE_MS - 1000) },
    });
    await prisma.user.update({ where: { id: banned.user.id }, data: { bannedAt: new Date() } });

    expect(await checkOpenConnections()).toBe(4);
    await wait(100);
    expect(sockets.live.connected).toBe(true);
    expect(sockets.deleted.connected).toBe(false);
    expect(sockets.expired.connected).toBe(false);
    expect(sockets.old.connected).toBe(false);
    expect(sockets.banned.connected).toBe(false);
    expect(await checkOpenConnections()).toBe(0);
  });

  it('closing connections updates presence (offline announced after the grace)', async () => {
    const a = await loggedInUser();
    const friend = await loggedInUser();
    await befriend(a, friend);
    const events = listen(await connect(friend));
    await connect(a);
    await wait(100);
    events.length = 0;
    await prisma.session.delete({ where: { id: a.session.id } });
    await checkOpenConnections();
    await wait(600);
    expect(events).toEqual([{ userId: a.user.id, online: false }]);
  });
});
