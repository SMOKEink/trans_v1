import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { config } from '../src/lib/config';
import { resetPresence } from '../src/lib/presence';
import { closeSocketServer, createSocketServer } from '../src/lib/socket';
import { uploadLimiter } from '../src/lib/upload';
import { messageLimiter } from '../src/modules/chat/routes';
import { chatPair, say } from './helpers/chat';
import { resetDatabase } from './helpers/db';
import { api, app, ORIGIN } from './helpers/http';
import { png } from './helpers/images';

// Live pushes of chat events with a REAL Socket.IO server and clients (as in presence.test.ts).

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Member = { cookie: string };

let url = '';
let stopServer: () => Promise<void>;
const clients: Socket[] = [];

beforeEach(async () => {
  uploadLimiter.clear();
  messageLimiter.clear();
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
  await rm(config.UPLOADS_DIR, { recursive: true, force: true });
});

async function connect(user: Member): Promise<Socket> {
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
  await wait(50);
  return client;
}

function record(client: Socket, event: string) {
  const received: unknown[] = [];
  client.on(event, (payload) => received.push(payload));
  return received;
}

describe('F09 live chat events', () => {
  it('message:new reaches both members (all tabs), never a third user', async () => {
    const pair = await chatPair();
    const sellerTab1 = await connect(pair.seller);
    const sellerTab2 = await connect(pair.seller);
    const buyerTab = await connect(pair.buyer);
    const strangerTab = await connect(pair.stranger);
    const seen = [sellerTab1, sellerTab2, buyerTab, strangerTab].map((c) =>
      record(c, 'message:new'),
    );

    const sent = await say(pair.buyer.cookie, pair.conversationId, 'Salam');
    expect(sent.status).toBe(201);
    await wait(150);

    for (const events of seen.slice(0, 3)) {
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        conversationId: pair.conversationId,
        message: { id: sent.body.id, body: 'Salam', senderId: pair.buyer.user.id },
      });
    }
    expect(seen[3]).toHaveLength(0);
  });

  it('a refused message (read-only) pushes nothing', async () => {
    const pair = await chatPair();
    await api(pair.seller.cookie).delete(`/api/listings/${pair.listing.id}`);
    const buyerTab = await connect(pair.buyer);
    const events = record(buyerTab, 'message:new');
    expect((await say(pair.buyer.cookie, pair.conversationId, 'hi')).status).toBe(403);
    await wait(100);
    expect(events).toHaveLength(0);
  });

  it('an uploaded file is pushed as a message; deleting it pushes message:updated to both', async () => {
    const pair = await chatPair();
    const sellerTab = await connect(pair.seller);
    const buyerTab = await connect(pair.buyer);
    const strangerTab = await connect(pair.stranger);
    const newOnSeller = record(sellerTab, 'message:new');
    const updatedOnSeller = record(sellerTab, 'message:updated');
    const updatedOnBuyer = record(buyerTab, 'message:updated');
    const updatedOnStranger = record(strangerTab, 'message:updated');

    const upload = await api(pair.buyer.cookie)
      .post(`/api/conversations/${pair.conversationId}/attachments`)
      .attach('file', await png(), { filename: 'a.png', contentType: 'image/png' });
    expect(upload.status).toBe(201);
    await wait(100);
    expect(newOnSeller).toHaveLength(1);
    expect(newOnSeller[0]).toMatchObject({ message: { attachment: { isImage: true } } });

    const id = upload.body.attachment.id;
    expect((await api(pair.buyer.cookie).delete(`/api/attachments/${id}`)).status).toBe(204);
    await wait(100);
    for (const events of [updatedOnSeller, updatedOnBuyer]) {
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        conversationId: pair.conversationId,
        message: { id: upload.body.id, attachment: { deleted: true, url: null } },
      });
    }
    expect(updatedOnStranger).toHaveLength(0);
  });

  it('reading or hiding a conversation tells my other tabs (conversation:changed), not the other person', async () => {
    const pair = await chatPair();
    await say(pair.buyer.cookie, pair.conversationId, 'hello');
    await connect(pair.seller);
    const sellerTab2 = await connect(pair.seller);
    const buyerTab = await connect(pair.buyer);
    const tab2 = record(sellerTab2, 'conversation:changed');
    const buyer = record(buyerTab, 'conversation:changed');

    await api(pair.seller.cookie).post(`/api/conversations/${pair.conversationId}/read`);
    await api(pair.seller.cookie).delete(`/api/conversations/${pair.conversationId}`);
    await wait(100);
    expect(tab2).toHaveLength(2);
    expect(tab2[0]).toEqual({ conversationId: pair.conversationId });
    expect(buyer).toHaveLength(0);
  });
});
