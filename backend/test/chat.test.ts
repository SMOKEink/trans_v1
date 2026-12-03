import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/db';
import { canSendMessage } from '../src/modules/chat/can-send';
import { messageLimiter } from '../src/modules/chat/routes';
import { api } from './helpers/http';
import { chatPair, say, startConversation } from './helpers/chat';
import { resetDatabase } from './helpers/db';
import { loggedInUser } from './helpers/factories';
import { expectGarbageQueryRejected, expectGarbageRejected } from './helpers/garbage';
import { makeListing } from './helpers/listings';

beforeEach(async () => {
  messageLimiter.clear();
  await resetDatabase();
});

const block = (cookie: string, userId: string) => api(cookie).post('/api/blocks').send({ userId });

describe('F09 POST /api/conversations (start rules)', () => {
  it('201 for a new conversation (2 members, roles), 200 for the same one afterwards', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const listing = await makeListing(seller.user.id, { title: 'Vélo' });

    const first = await startConversation(buyer.cookie, listing.id);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      role: 'BUYER',
      listing: { id: listing.id, title: 'Vélo', status: 'AVAILABLE' },
      otherUser: { id: seller.user.id, deleted: false },
      unreadCount: 0,
      canSend: true,
      cannotSendReason: null,
    });
    const members = await prisma.conversationMember.findMany({
      where: { conversationId: first.body.id },
    });
    expect(members.map((m) => `${m.userId}:${m.role}`).sort()).toEqual(
      [`${buyer.user.id}:BUYER`, `${seller.user.id}:SELLER`].sort(),
    );

    const second = await startConversation(buyer.cookie, listing.id);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.conversation.count()).toBe(1);
  });

  it('works on a RESERVED listing', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const listing = await makeListing(seller.user.id, { status: 'RESERVED' });
    expect((await startConversation(buyer.cookie, listing.id)).status).toBe(201);
  });

  it('your own listing → 400 CANNOT_CHAT_OWN_LISTING', async () => {
    const seller = await loggedInUser();
    const listing = await makeListing(seller.user.id);
    const res = await startConversation(seller.cookie, listing.id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CANNOT_CHAT_OWN_LISTING');
    expect(await prisma.conversation.count()).toBe(0);
  });

  it('a NEW conversation on a SOLD or REMOVED listing → 409 LISTING_NOT_AVAILABLE', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    for (const status of ['SOLD', 'REMOVED'] as const) {
      const listing = await makeListing(seller.user.id, { status });
      const res = await startConversation(buyer.cookie, listing.id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('LISTING_NOT_AVAILABLE');
    }
    expect(await prisma.conversation.count()).toBe(0);
  });

  it('an EXISTING conversation continues after the listing is sold', async () => {
    const { seller, buyer, listing, conversationId } = await chatPair();
    const sold = await api(seller.cookie)
      .post(`/api/listings/${listing.id}/sell`)
      .send({ buyerId: buyer.user.id });
    expect(sold.status).toBe(200);

    const again = await startConversation(buyer.cookie, listing.id);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(conversationId);
    expect(again.body.listing.status).toBe('SOLD');
    expect(again.body.canSend).toBe(true); // SOLD is not read-only
    expect((await say(buyer.cookie, conversationId, 'When can we meet?')).status).toBe(201);
  });

  it('unknown listing → 404; seller banned or deleted → 404', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const missing = await startConversation(buyer.cookie, '00000000-0000-4000-8000-000000000000');
    expect(missing.status).toBe(404);

    const listing = await makeListing(seller.user.id);
    await prisma.user.update({ where: { id: seller.user.id }, data: { bannedAt: new Date() } });
    expect((await startConversation(buyer.cookie, listing.id)).status).toBe(404);
    await prisma.user.update({
      where: { id: seller.user.id },
      data: { bannedAt: null, deletedAt: new Date() },
    });
    expect((await startConversation(buyer.cookie, listing.id)).status).toBe(404);
  });

  it('blocked either way → the same silent 404', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const other = await loggedInUser();
    const listing = await makeListing(seller.user.id);
    await block(seller.cookie, buyer.user.id); // the seller blocked the buyer
    expect((await startConversation(buyer.cookie, listing.id)).status).toBe(404);

    await block(other.cookie, seller.user.id); // the buyer-to-be blocked the seller
    expect((await startConversation(other.cookie, listing.id)).status).toBe(404);
    expect(await prisma.conversation.count()).toBe(0);
  });

  it('401 for a guest; garbage bodies → clean 4xx', async () => {
    expect(
      (await startConversation(undefined, '00000000-0000-4000-8000-000000000000')).status,
    ).toBe(401);
    const { buyer } = await chatPair();
    await expectGarbageRejected((body) =>
      api(buyer.cookie)
        .post('/api/conversations')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect((await startConversation(buyer.cookie, 'not-a-uuid')).status).toBe(400);
  });

  it('concurrency: simultaneous starts create ONE conversation (one 201, the rest 200)', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const listing = await makeListing(seller.user.id);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => startConversation(buyer.cookie, listing.id)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(5);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await prisma.conversation.count()).toBe(1);
    expect(await prisma.conversationMember.count()).toBe(2);
  });
});

describe('F09 canSendMessage (the one rule)', () => {
  it('open conversation → can send', async () => {
    const { buyer, conversationId } = await chatPair();
    expect(await canSendMessage(conversationId, buyer.user.id)).toEqual({ canSend: true });
  });

  it('each reason → 403 CANNOT_SEND with details.reason; the header still shows title + REMOVED', async () => {
    // LISTING_REMOVED
    {
      const { seller, buyer, listing, conversationId } = await chatPair({ title: 'Table' });
      const removed = await api(seller.cookie).delete(`/api/listings/${listing.id}`);
      expect(removed.status).toBe(204);
      for (const who of [buyer, seller]) {
        const res = await say(who.cookie, conversationId, 'hello');
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('CANNOT_SEND');
        expect(res.body.error.details.reason).toBe('LISTING_REMOVED');
      }
      const header = await api(buyer.cookie).get(`/api/conversations/${conversationId}`);
      expect(header.status).toBe(200);
      expect(header.body.listing).toMatchObject({
        title: 'Table',
        status: 'REMOVED',
        coverThumbUrl: null,
      });
      expect(header.body).toMatchObject({ canSend: false, cannotSendReason: 'LISTING_REMOVED' });
    }
    // OTHER_USER_DELETED
    {
      const { seller, buyer, conversationId } = await chatPair();
      await prisma.user.update({ where: { id: seller.user.id }, data: { deletedAt: new Date() } });
      const res = await say(buyer.cookie, conversationId, 'hello');
      expect(res.status).toBe(403);
      expect(res.body.error.details.reason).toBe('OTHER_USER_DELETED');
      const header = await api(buyer.cookie).get(`/api/conversations/${conversationId}`);
      expect(header.body.otherUser.deleted).toBe(true);
      expect(header.body.otherUser.avatarUrl).toBeNull();
    }
    // OTHER_USER_BANNED
    {
      const { seller, buyer, conversationId } = await chatPair();
      await prisma.user.update({ where: { id: seller.user.id }, data: { bannedAt: new Date() } });
      const res = await say(buyer.cookie, conversationId, 'hello');
      expect(res.body.error.details.reason).toBe('OTHER_USER_BANNED');
    }
    // BLOCKED, in both directions
    {
      const { seller, buyer, conversationId } = await chatPair();
      await block(seller.cookie, buyer.user.id);
      for (const who of [buyer, seller]) {
        const res = await say(who.cookie, conversationId, 'hello');
        expect(res.status).toBe(403);
        expect(res.body.error.details.reason).toBe('BLOCKED');
      }
      const header = await api(buyer.cookie).get(`/api/conversations/${conversationId}`);
      expect(header.body).toMatchObject({ canSend: false, cannotSendReason: 'BLOCKED' });
    }
    expect(await prisma.message.count()).toBe(0);
  });
});

describe('F09 messages', () => {
  it('POST creates the message (trimmed) and updates the conversation state', async () => {
    const { seller, buyer, conversationId } = await chatPair();
    const res = await say(buyer.cookie, conversationId, '  Salam, is it available?  ');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      conversationId,
      senderId: buyer.user.id,
      body: 'Salam, is it available?',
      attachment: null,
    });
    const conversation = await prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    expect(conversation.lastMessageAt.toISOString()).toBe(res.body.createdAt);
    const member = await prisma.conversationMember.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId, userId: buyer.user.id } },
    });
    expect(member.lastReadAt?.toISOString()).toBe(res.body.createdAt); // own messages are read

    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: seller.user.id },
    });
    expect(notification).toMatchObject({
      type: 'NEW_MESSAGES',
      groupKey: `conversation:${conversationId}`,
      actorId: buyer.user.id,
      readAt: null,
    });
    expect(await prisma.notification.count({ where: { userId: buyer.user.id } })).toBe(0);
  });

  it('garbage bodies → 4xx, nothing saved; too long / empty / whitespace → 400', async () => {
    const { buyer, conversationId } = await chatPair();
    await expectGarbageRejected((body) =>
      api(buyer.cookie)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    for (const body of ['', '   \n ', 'x'.repeat(2001), 42, null, ['a']]) {
      const res = await say(buyer.cookie, conversationId, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await say(buyer.cookie, conversationId, 'x'.repeat(2000))).status).toBe(201);
    expect(await prisma.message.count()).toBe(1);
  });

  it('401 for a guest; 404 for a non-member and for an unknown conversation', async () => {
    const { stranger, conversationId } = await chatPair();
    expect((await say(undefined, conversationId, 'hi')).status).toBe(401);
    expect((await say(stranger.cookie, conversationId, 'hi')).status).toBe(404);
    expect((await say(stranger.cookie, '00000000-0000-4000-8000-000000000000', 'hi')).status).toBe(
      404,
    );
    expect((await say(stranger.cookie, 'nope', 'hi')).status).toBe(400);
    expect(await prisma.message.count()).toBe(0);
  });

  it('rate limit: over the limit → 429 with Retry-After', async () => {
    const { buyer, conversationId } = await chatPair();
    for (let i = 0; i < 1000; i++) messageLimiter.hit(buyer.user.id); // the test limit is 1000/min
    const res = await say(buyer.cookie, conversationId, 'one too many');
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(await prisma.message.count()).toBe(0);
  });

  it('concurrency: parallel messages are all saved, none lost', async () => {
    const { buyer, conversationId } = await chatPair();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => say(buyer.cookie, conversationId, `m${i}`)),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await prisma.message.count()).toBe(8);
  });
});

describe('F09 history (cursor)', () => {
  it('pages without gaps or duplicates, even when many messages share the same createdAt', async () => {
    const { buyer, seller, conversationId } = await chatPair();
    const sameInstant = new Date('2026-01-01T10:00:00.000Z');
    await prisma.message.createMany({
      data: Array.from({ length: 70 }, (_, i) => ({
        conversationId,
        senderId: i % 2 ? buyer.user.id : seller.user.id,
        body: `m${i}`,
        // 60 of them in the SAME millisecond, 10 later
        createdAt: i < 60 ? sameInstant : new Date(sameInstant.getTime() + (i - 59) * 1000),
      })),
    });
    const all = await prisma.message.findMany({ where: { conversationId } });

    const seen: string[] = [];
    let before: string | null = null;
    let pages = 0;
    do {
      const url: string = `/api/conversations/${conversationId}/messages?limit=25${before ? `&before=${before}` : ''}`;
      const res = await api(buyer.cookie).get(url);
      expect(res.status).toBe(200);
      const ids = res.body.items.map((m: { id: string }) => m.id);
      // inside a page: oldest → newest
      const times = res.body.items.map((m: { createdAt: string }) => m.createdAt);
      expect([...times].sort()).toEqual(times);
      seen.unshift(...ids); // older pages go in front
      before = res.body.nextBefore;
      pages += 1;
    } while (before && pages < 10);

    expect(pages).toBe(3);
    expect(seen).toHaveLength(70);
    expect(new Set(seen).size).toBe(70);
    expect(new Set(seen)).toEqual(new Set(all.map((m) => m.id)));
    // the very first page holds the NEWEST messages
    const first = await api(buyer.cookie).get(
      `/api/conversations/${conversationId}/messages?limit=3`,
    );
    expect(first.body.items.map((m: { body: string }) => m.body)).toEqual(['m67', 'm68', 'm69']);
  });

  it('only shows messages newer than my hiddenAt; 404 non-member; 401; garbage query', async () => {
    const { buyer, seller, stranger, conversationId } = await chatPair();
    await say(buyer.cookie, conversationId, 'old one');
    await api(buyer.cookie).delete(`/api/conversations/${conversationId}`);
    await new Promise((r) => setTimeout(r, 5));
    await say(seller.cookie, conversationId, 'new one');

    const mine = await api(buyer.cookie).get(`/api/conversations/${conversationId}/messages`);
    expect(mine.body.items.map((m: { body: string }) => m.body)).toEqual(['new one']);
    const theirs = await api(seller.cookie).get(`/api/conversations/${conversationId}/messages`);
    expect(theirs.body.items).toHaveLength(2); // the seller still sees everything

    expect(
      (await api(stranger.cookie).get(`/api/conversations/${conversationId}/messages`)).status,
    ).toBe(404);
    expect((await api().get(`/api/conversations/${conversationId}/messages`)).status).toBe(401);
    await expectGarbageQueryRejected((query) =>
      api(buyer.cookie).get(`/api/conversations/${conversationId}/messages`).query(query),
    );
    const badCursor = await api(buyer.cookie).get(
      `/api/conversations/${conversationId}/messages?before=00000000-0000-4000-8000-000000000000`,
    );
    expect(badCursor.status).toBe(400);
  });
});

describe('F09 inbox, unread counts, read, delete from inbox', () => {
  it('lists my conversations newest first with preview, other user and unread count', async () => {
    const seller = await loggedInUser();
    const buyer = await loggedInUser();
    const a = await makeListing(seller.user.id, { title: 'Chair' });
    const b = await makeListing(seller.user.id, { title: 'Lamp' });
    const ca = (await startConversation(buyer.cookie, a.id)).body.id;
    const cb = (await startConversation(buyer.cookie, b.id)).body.id;
    await say(buyer.cookie, ca, 'about the chair');
    await say(buyer.cookie, cb, 'about the lamp');
    await say(seller.cookie, ca, 'yes, still here');

    const res = await api(buyer.cookie).get('/api/conversations');
    expect(res.status).toBe(200);
    expect(res.body.items.map((c: { listing: { title: string } }) => c.listing.title)).toEqual([
      'Chair',
      'Lamp',
    ]);
    expect(res.body.items[0]).toMatchObject({
      id: ca,
      otherUser: { id: seller.user.id, username: seller.user.username, deleted: false },
      lastMessage: { senderId: seller.user.id, body: 'yes, still here', hasAttachment: false },
      unreadCount: 1,
    });
    expect(res.body.items[1].unreadCount).toBe(0);
    // the seller sees the same conversations from their side
    const sellerSide = await api(seller.cookie).get('/api/conversations');
    expect(sellerSide.body.items.map((c: { id: string }) => c.id)).toEqual([ca, cb]);
    expect(sellerSide.body.items[1]).toMatchObject({ role: 'SELLER', unreadCount: 1 });
  });

  it('a conversation without any message is not in the inbox; strangers never see it', async () => {
    const { buyer, stranger } = await chatPair();
    expect((await api(buyer.cookie).get('/api/conversations')).body.items).toHaveLength(0);
    expect((await api(stranger.cookie).get('/api/conversations')).body.items).toHaveLength(0);
  });

  it('401 for guests, garbage query refused', async () => {
    expect((await api().get('/api/conversations')).status).toBe(401);
    expect((await api().get('/api/conversations/unread-count')).status).toBe(401);
    const { buyer } = await chatPair();
    await expectGarbageQueryRejected((query) =>
      api(buyer.cookie).get('/api/conversations').query(query),
    );
  });

  it('unread-count totals the other person messages; read puts it back to 0', async () => {
    const { seller, buyer, conversationId } = await chatPair();
    await say(buyer.cookie, conversationId, 'one');
    await say(buyer.cookie, conversationId, 'two');
    expect((await api(seller.cookie).get('/api/conversations/unread-count')).body).toEqual({
      count: 2,
    });
    expect((await api(buyer.cookie).get('/api/conversations/unread-count')).body).toEqual({
      count: 0,
    }); // my own messages are never unread

    const read = await api(seller.cookie).post(`/api/conversations/${conversationId}/read`);
    expect(read.status).toBe(204);
    expect((await api(seller.cookie).get('/api/conversations/unread-count')).body.count).toBe(0);
    const header = await api(seller.cookie).get(`/api/conversations/${conversationId}`);
    expect(header.body.unreadCount).toBe(0);
  });

  it('04 §3.4: the unread count ignores messages older than hiddenAt', async () => {
    const { seller, buyer, conversationId } = await chatPair();
    await say(buyer.cookie, conversationId, 'before the delete 1');
    await say(buyer.cookie, conversationId, 'before the delete 2');
    expect((await api(seller.cookie).get('/api/conversations/unread-count')).body.count).toBe(2);

    expect((await api(seller.cookie).delete(`/api/conversations/${conversationId}`)).status).toBe(
      204,
    );
    expect((await api(seller.cookie).get('/api/conversations/unread-count')).body.count).toBe(0);
    expect((await api(seller.cookie).get('/api/conversations')).body.items).toHaveLength(0);

    await new Promise((r) => setTimeout(r, 5));
    await say(buyer.cookie, conversationId, 'after the delete');
    expect((await api(seller.cookie).get('/api/conversations/unread-count')).body.count).toBe(1);
    const inbox = await api(seller.cookie).get('/api/conversations'); // reappears
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0]).toMatchObject({
      unreadCount: 1,
      lastMessage: { body: 'after the delete' },
    });
  });

  it('delete from my inbox: the other person is unaffected, no data is deleted', async () => {
    const { seller, buyer, conversationId } = await chatPair();
    await say(buyer.cookie, conversationId, 'hello');
    expect((await api(buyer.cookie).delete(`/api/conversations/${conversationId}`)).status).toBe(
      204,
    );
    expect((await api(buyer.cookie).get('/api/conversations')).body.items).toHaveLength(0);
    expect((await api(seller.cookie).get('/api/conversations')).body.items).toHaveLength(1);
    expect(await prisma.message.count()).toBe(1);
    const member = await prisma.conversationMember.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId, userId: buyer.user.id } },
    });
    expect(member.hiddenAt).not.toBeNull();
  });

  it('read / delete / header: 401, 404 for a non-member, 400 for a bad id', async () => {
    const { stranger, conversationId } = await chatPair();
    for (const [method, url] of [
      ['post', `/api/conversations/${conversationId}/read`],
      ['delete', `/api/conversations/${conversationId}`],
      ['get', `/api/conversations/${conversationId}`],
    ] as const) {
      expect((await api()[method](url)).status).toBe(401);
      expect((await api(stranger.cookie)[method](url)).status).toBe(404);
    }
    expect((await api(stranger.cookie).get('/api/conversations/not-a-uuid')).status).toBe(400);
    const member = await prisma.conversationMember.count({ where: { hiddenAt: { not: null } } });
    expect(member).toBe(0);
  });
});

describe('F09 notifications (NEW_MESSAGES grouped per conversation)', () => {
  it('one row per conversation; a new message makes it unread again; reading marks it read', async () => {
    const { seller, buyer, conversationId } = await chatPair();
    await say(buyer.cookie, conversationId, 'one');
    await say(buyer.cookie, conversationId, 'two');
    await say(buyer.cookie, conversationId, 'three');
    const rows = await prisma.notification.findMany({ where: { userId: seller.user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'NEW_MESSAGES', readAt: null });
    expect(rows[0]?.data).toMatchObject({ conversationId, listingTitle: 'Old bike' });

    await api(seller.cookie).post(`/api/conversations/${conversationId}/read`);
    const read = await prisma.notification.findFirstOrThrow({ where: { userId: seller.user.id } });
    expect(read.readAt).not.toBeNull();

    await say(buyer.cookie, conversationId, 'four');
    const again = await prisma.notification.findMany({ where: { userId: seller.user.id } });
    expect(again).toHaveLength(1);
    expect(again[0]?.id).toBe(read.id);
    expect(again[0]?.readAt).toBeNull();
  });
});
