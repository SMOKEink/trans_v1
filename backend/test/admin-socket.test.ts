import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { resetPresence } from '../src/lib/presence';
import { closeSocketServer, createSocketServer } from '../src/lib/socket';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { resetDatabase } from './helpers/db';
import { api, app, ORIGIN } from './helpers/http';
import { resetAuthRateLimits } from '../src/modules/auth/limits';

// Ban / delete must close the live connections of the user (real Socket.IO server and clients).

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let url = '';
let stopServer: () => Promise<void>;
const clients: Socket[] = [];

beforeEach(async () => {
  resetAuthRateLimits();
  resetPresence();
  await resetDatabase();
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

async function connect(cookie: string): Promise<Socket> {
  const client = ioClient(url, {
    transports: ['websocket'],
    extraHeaders: { Cookie: cookie, Origin: ORIGIN },
    reconnection: false,
  });
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    client.on('connect', () => resolve());
    client.on('connect_error', reject);
  });
  await wait(50);
  return client;
}

describe('F11 live connections are cut', () => {
  it('banning closes every open tab of the user, and only theirs', async () => {
    const moderator = await loggedInUser({ role: 'MODERATOR' });
    const victim = await loggedInUser();
    const bystander = await loggedInUser();
    const tab1 = await connect(victim.cookie);
    const tab2 = await connect(victim.cookie);
    const other = await connect(bystander.cookie);

    const res = await api(moderator.cookie)
      .post(`/api/admin/users/${victim.user.id}/ban`)
      .send({ reason: 'spam' });
    expect(res.status).toBe(200);
    await wait(150);
    expect(tab1.connected).toBe(false);
    expect(tab2.connected).toBe(false);
    expect(other.connected).toBe(true);
  });

  it('a refused ban (rank too low) closes nothing', async () => {
    const moderator = await loggedInUser({ role: 'MODERATOR' });
    const peer = await loggedInUser({ role: 'MODERATOR' });
    const tab = await connect(peer.cookie);
    const res = await api(moderator.cookie)
      .post(`/api/admin/users/${peer.user.id}/ban`)
      .send({ reason: 'spam' });
    expect(res.status).toBe(403);
    await wait(100);
    expect(tab.connected).toBe(true);
  });

  it('admin delete closes the connections', async () => {
    const admin = await loggedInUser({ role: 'ADMIN' });
    const victim = await loggedInUser();
    const tab = await connect(victim.cookie);
    expect((await api(admin.cookie).delete(`/api/admin/users/${victim.user.id}`)).status).toBe(204);
    await wait(150);
    expect(tab.connected).toBe(false);
  });

  it('self deletion closes the connections', async () => {
    const me = await loggedInUser();
    await createUser();
    const tab = await connect(me.cookie);
    const res = await api(me.cookie).delete('/api/account').send({ password: TEST_PASSWORD });
    expect(res.status).toBe(204);
    await wait(150);
    expect(tab.connected).toBe(false);
  });
});
