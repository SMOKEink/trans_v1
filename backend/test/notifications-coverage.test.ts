import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/db';
import { runCleanup } from '../src/lib/cleanup';
import { resetAuthRateLimits } from '../src/modules/auth/limits';
import { messageLimiter } from '../src/modules/chat/routes';
import { uploadLimiter } from '../src/lib/upload';
import { chatPair, say } from './helpers/chat';
import { resetDatabase } from './helpers/db';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { api } from './helpers/http';
import { png } from './helpers/images';
import {
  makeConversation,
  makeFavorite,
  makeFriends,
  makeListing,
  validListing,
} from './helpers/listings';

// The coverage audit of design §8: for every row of the recipient table whose feature exists, the
// REAL action goes through the API and we check who got which notification (and who did not).

beforeEach(async () => {
  resetAuthRateLimits();
  messageLimiter.clear();
  uploadLimiter.clear();
  await resetDatabase();
});

type Session = Awaited<ReturnType<typeof loggedInUser>>;

// "userId → types" for everybody who got something.
async function received() {
  const rows = await prisma.notification.findMany({ orderBy: { createdAt: 'asc' } });
  const map = new Map<string, string[]>();
  for (const row of rows) map.set(row.userId, [...(map.get(row.userId) ?? []), row.type]);
  return map;
}
const typesOf = async (user: Session) => (await received()).get(user.user.id) ?? [];

// Seller + a favoriter + a chatter + a friend of the seller + a stranger who has nothing to do with it.
async function scene(status: 'AVAILABLE' | 'RESERVED' = 'AVAILABLE') {
  const seller = await loggedInUser();
  const favoriter = await loggedInUser();
  const chatter = await loggedInUser();
  const stranger = await loggedInUser();
  const listing = await makeListing(seller.user.id, { status, price: 100, title: 'Old bike' });
  await makeFavorite(favoriter.user.id, listing.id);
  await makeConversation(listing.id, chatter.user.id);
  return { seller, favoriter, chatter, stranger, listing };
}

describe('F10 audit: listings', () => {
  it('listing created → the seller friends only (not the seller, not strangers)', async () => {
    const seller = await loggedInUser();
    const friend = await loggedInUser();
    const stranger = await loggedInUser();
    await makeFriends(seller.user.id, friend.user.id);
    const res = await api(seller.cookie).post('/api/listings').send(validListing);
    expect(res.status).toBe(201);
    expect(await typesOf(friend)).toEqual(['LISTING_CREATED']);
    expect(await typesOf(seller)).toEqual([]);
    expect(await typesOf(stranger)).toEqual([]);
  });

  it('price changed → favoriters + chatters, ONE grouped row each, not the seller', async () => {
    const s = await scene();
    const res = await api(s.seller.cookie)
      .patch(`/api/listings/${s.listing.id}`)
      .send({ price: 80 });
    expect(res.status).toBe(200);
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_PRICE_CHANGED']);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_PRICE_CHANGED']);
    expect(await typesOf(s.seller)).toEqual([]);
    expect(await typesOf(s.stranger)).toEqual([]);
    const row = await prisma.notification.findFirstOrThrow({
      where: { userId: s.favoriter.user.id },
    });
    expect(row.groupKey).toBe(`listing:${s.listing.id}`);
    expect(row.actorId).toBe(s.seller.user.id);
    expect(row.data).toMatchObject({ oldPrice: 100, newPrice: 80, listingTitle: 'Old bike' });
  });

  it('a change that does not touch the price notifies nobody', async () => {
    const s = await scene();
    await api(s.seller.cookie)
      .patch(`/api/listings/${s.listing.id}`)
      .send({ title: 'Better title' });
    expect((await received()).size).toBe(0);
  });

  it('reserved → favoriters + chatters', async () => {
    const s = await scene();
    expect((await api(s.seller.cookie).post(`/api/listings/${s.listing.id}/reserve`)).status).toBe(
      200,
    );
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_RESERVED']);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_RESERVED']);
    expect(await typesOf(s.seller)).toEqual([]);
    expect(await typesOf(s.stranger)).toEqual([]);
  });

  it('available again → favoriters + chatters', async () => {
    const s = await scene('RESERVED');
    const res = await api(s.seller.cookie).post(`/api/listings/${s.listing.id}/make-available`);
    expect(res.status).toBe(200);
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_AVAILABLE_AGAIN']);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_AVAILABLE_AGAIN']);
    expect(await typesOf(s.seller)).toEqual([]);
  });

  it('sold to a buyer → buyer gets SOLD_TO_YOU, the other watchers get SOLD, the seller nothing', async () => {
    const s = await scene();
    const res = await api(s.seller.cookie)
      .post(`/api/listings/${s.listing.id}/sell`)
      .send({ buyerId: s.chatter.user.id });
    expect(res.status).toBe(200);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_SOLD_TO_YOU']);
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_SOLD']);
    expect(await typesOf(s.seller)).toEqual([]);
    expect(await typesOf(s.stranger)).toEqual([]);
  });

  it('sold outside jotia (no buyer) → all watchers get SOLD', async () => {
    const s = await scene();
    await api(s.seller.cookie).post(`/api/listings/${s.listing.id}/sell`).send({ buyerId: null });
    expect(await typesOf(s.chatter)).toEqual(['LISTING_SOLD']);
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_SOLD']);
  });

  it('removed by the seller → favoriters + chatters (favorites are deleted AFTER)', async () => {
    const s = await scene();
    expect((await api(s.seller.cookie).delete(`/api/listings/${s.listing.id}`)).status).toBe(204);
    expect(await typesOf(s.favoriter)).toEqual(['LISTING_REMOVED']);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_REMOVED']);
    expect(await typesOf(s.seller)).toEqual([]);
    expect(await prisma.favorite.count()).toBe(0);
  });

  it('someone who is both favoriter and chatter gets ONE notification', async () => {
    const s = await scene();
    await makeFavorite(s.chatter.user.id, s.listing.id);
    await api(s.seller.cookie).post(`/api/listings/${s.listing.id}/reserve`);
    expect(await typesOf(s.chatter)).toEqual(['LISTING_RESERVED']);
  });

  it('a stranger cannot trigger notifications (404 and nothing created)', async () => {
    const s = await scene();
    const res = await api(s.stranger.cookie).post(`/api/listings/${s.listing.id}/reserve`);
    expect(res.status).toBe(404);
    expect((await received()).size).toBe(0);
  });
});

describe('F10 audit: chat', () => {
  it('new message → the OTHER participant, grouped per conversation, with the unread count', async () => {
    const pair = await chatPair();
    await say(pair.buyer.cookie, pair.conversationId, 'one');
    await say(pair.buyer.cookie, pair.conversationId, 'two');
    await say(pair.buyer.cookie, pair.conversationId, 'three');
    expect(await typesOf(pair.seller)).toEqual(['NEW_MESSAGES']); // ONE row for 3 messages
    expect(await typesOf(pair.buyer)).toEqual([]);
    expect(await typesOf(pair.stranger)).toEqual([]);
    const list = await api(pair.seller.cookie).get('/api/notifications');
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ type: 'NEW_MESSAGES', count: 3 });
  });

  it('new file → the other participant (same grouped notification)', async () => {
    const pair = await chatPair();
    const res = await api(pair.buyer.cookie)
      .post(`/api/conversations/${pair.conversationId}/attachments`)
      .attach('file', await png(100, 100), { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(await typesOf(pair.seller)).toEqual(['NEW_MESSAGES']);
    expect(await typesOf(pair.buyer)).toEqual([]);
  });

  it('file deleted in chat → the other participant, not the one who deleted it', async () => {
    const pair = await chatPair();
    const sent = await api(pair.buyer.cookie)
      .post(`/api/conversations/${pair.conversationId}/attachments`)
      .attach('file', await png(100, 100), { filename: 'a.png', contentType: 'image/png' });
    const res = await api(pair.buyer.cookie).delete(`/api/attachments/${sent.body.attachment.id}`);
    expect(res.status).toBe(204);
    expect(await typesOf(pair.seller)).toEqual(['NEW_MESSAGES', 'CHAT_FILE_DELETED']);
    expect(await typesOf(pair.buyer)).toEqual([]);
  });

  it('the NEW_MESSAGES count ignores what was read and what was hidden', async () => {
    const pair = await chatPair();
    await say(pair.buyer.cookie, pair.conversationId, 'one');
    await say(pair.buyer.cookie, pair.conversationId, 'two');
    await api(pair.seller.cookie).post(`/api/conversations/${pair.conversationId}/read`);
    await say(pair.buyer.cookie, pair.conversationId, 'three');
    const list = await api(pair.seller.cookie).get('/api/notifications');
    expect(list.body.items[0].count).toBe(1);
    await api(pair.seller.cookie).delete(`/api/conversations/${pair.conversationId}`); // hide
    const after = await api(pair.seller.cookie).get('/api/notifications');
    expect(after.body.items[0].count).toBe(0);
  });
});

describe('F10 audit: friends and login', () => {
  it('friend request received → the receiver only', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    expect(await typesOf(b)).toEqual(['FRIEND_REQUEST_RECEIVED']);
    expect(await typesOf(a)).toEqual([]);
  });

  it('friend request accepted → the sender only', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    await api(b.cookie).post(`/api/friends/requests/${a.user.id}/accept`);
    expect(await typesOf(a)).toEqual(['FRIEND_REQUEST_ACCEPTED']);
    expect(await typesOf(b)).toEqual(['FRIEND_REQUEST_RECEIVED']);
  });

  it('removed as friend → the removed person only', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await makeFriends(a.user.id, b.user.id);
    await api(a.cookie).delete(`/api/friends/${b.user.id}`);
    expect(await typesOf(b)).toEqual(['FRIEND_REMOVED']);
    expect(await typesOf(a)).toEqual([]);
  });

  it('exception: declined and cancelled requests are not announced', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    const c = await loggedInUser();
    await api(a.cookie).post('/api/friends/requests').send({ userId: b.user.id });
    await api(b.cookie).post(`/api/friends/requests/${a.user.id}/decline`);
    await api(a.cookie).post('/api/friends/requests').send({ userId: c.user.id });
    await api(a.cookie).delete(`/api/friends/requests/${c.user.id}`);
    expect(await typesOf(a)).toEqual([]); // the requester is never told about a decline
    expect(await typesOf(b)).toEqual(['FRIEND_REQUEST_RECEIVED']); // nothing new
    expect(await prisma.notification.count({ where: { type: 'FRIEND_REQUEST_ACCEPTED' } })).toBe(0);
  });

  it('exception: blocking never notifies anybody, even when it removes a friendship', async () => {
    const a = await loggedInUser();
    const b = await loggedInUser();
    await makeFriends(a.user.id, b.user.id);
    expect((await api(a.cookie).post('/api/blocks').send({ userId: b.user.id })).status).toBe(201);
    expect((await received()).size).toBe(0);
    await api(a.cookie).delete(`/api/blocks/${b.user.id}`);
    expect((await received()).size).toBe(0);
  });

  it('new login → NEW_LOGIN for the user; signup (first login) does not', async () => {
    const signup = await api().post('/api/auth/signup').send({
      email: 'first@test.ma',
      username: 'firstuser',
      password: 'secret-pass!',
      language: 'EN',
    });
    expect(signup.status).toBe(201);
    expect(await prisma.notification.count()).toBe(0);
    const login = await api()
      .post('/api/auth/login')
      .send({ email: 'first@test.ma', password: 'secret-pass!' });
    expect(login.status).toBe(200);
    const rows = await prisma.notification.findMany();
    expect(rows.map((r) => [r.type, r.userId])).toEqual([['NEW_LOGIN', login.body.id]]);
  });

  it('own actions never notify yourself (login of another user is not mine)', async () => {
    const user = await createUser();
    const other = await createUser();
    await api().post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD });
    expect(await prisma.notification.count({ where: { userId: other.id } })).toBe(0);
  });
});

describe('F10 rules: grouping, reading, retention', () => {
  it('a grouped notification goes back to unread and its updatedAt moves up', async () => {
    const s = await scene();
    await api(s.seller.cookie).patch(`/api/listings/${s.listing.id}`).send({ price: 90 });
    const first = await prisma.notification.findFirstOrThrow({
      where: { userId: s.favoriter.user.id },
    });
    const read = await api(s.favoriter.cookie).post(`/api/notifications/${first.id}/read`);
    expect(read.status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 15));

    await api(s.seller.cookie).patch(`/api/listings/${s.listing.id}`).send({ price: 70 });
    const rows = await prisma.notification.findMany({ where: { userId: s.favoriter.user.id } });
    expect(rows).toHaveLength(1); // upsert, not a second row
    expect(rows[0]!.id).toBe(first.id);
    expect(rows[0]!.readAt).toBeNull();
    expect(rows[0]!.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
    expect(rows[0]!.data).toMatchObject({ oldPrice: 90, newPrice: 70 });
  });

  it('reading a conversation marks its notification read (and the counter goes down)', async () => {
    const pair = await chatPair();
    await say(pair.buyer.cookie, pair.conversationId, 'hello');
    const count = async () =>
      (await api(pair.seller.cookie).get('/api/notifications/unread-count')).body.count;
    expect(await count()).toBe(1);
    await api(pair.seller.cookie).post(`/api/conversations/${pair.conversationId}/read`);
    expect(await count()).toBe(0);
    await say(pair.buyer.cookie, pair.conversationId, 'again'); // new message: unread again
    expect(await count()).toBe(1);
  });

  it('the 90-day cleanup deletes old notifications (by updatedAt) and keeps recent ones', async () => {
    const user = await createUser();
    const old = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const recent = new Date(Date.now() - 80 * 24 * 60 * 60 * 1000);
    await prisma.notification.create({
      data: { userId: user.id, type: 'NEW_LOGIN', data: {}, updatedAt: old, createdAt: old },
    });
    await prisma.notification.create({
      data: { userId: user.id, type: 'NEW_LOGIN', data: {}, updatedAt: recent, createdAt: old },
    });
    await runCleanup();
    const left = await prisma.notification.findMany();
    expect(left).toHaveLength(1); // the grouped one that was bumped 80 days ago stays
    expect(left[0]!.updatedAt.getTime()).toBe(recent.getTime());
  });
});
