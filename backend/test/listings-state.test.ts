import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { rm } from 'node:fs/promises';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { makeConversation, makeFavorite, makeListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';

beforeEach(resetDatabase);
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const statusOf = async (id: string) =>
  (await prisma.listing.findUniqueOrThrow({ where: { id } })).status;

describe('F05 reserve / make-available', () => {
  it('AVAILABLE → RESERVED → AVAILABLE, watchers notified (grouped), seller not', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const fan = await createUser();
    const chatter = await createUser();
    await makeFavorite(fan.id, listing.id);
    await makeConversation(listing.id, chatter.id);

    const reserved = await api(cookie).post(`/api/listings/${listing.id}/reserve`);
    expect(reserved.status).toBe(200);
    expect(reserved.body.status).toBe('RESERVED');
    expect(await statusOf(listing.id)).toBe('RESERVED');
    let notes = await prisma.notification.findMany({ where: { type: 'LISTING_RESERVED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([fan.id, chatter.id].sort());

    const back = await api(cookie).post(`/api/listings/${listing.id}/make-available`);
    expect(back.status).toBe(200);
    expect(back.body.status).toBe('AVAILABLE');
    // Grouped per listing: ONE row per person, updated to the latest event, unread again.
    notes = await prisma.notification.findMany({ where: { groupKey: `listing:${listing.id}` } });
    expect(notes).toHaveLength(2);
    expect(notes.every((n) => n.type === 'LISTING_AVAILABLE_AGAIN' && n.readAt === null)).toBe(
      true,
    );
  });

  it('wrong state → 409 INVALID_LISTING_STATE', async () => {
    const { user, cookie } = await loggedInUser();
    const available = await makeListing(user.id);
    const reserved = await makeListing(user.id, { status: 'RESERVED' });
    const sold = await makeListing(user.id, { status: 'SOLD' });
    for (const [path, id] of [
      ['make-available', available.id], // already available
      ['reserve', reserved.id], // already reserved
      ['reserve', sold.id],
      ['make-available', sold.id],
    ] as const) {
      const res = await api(cookie).post(`/api/listings/${id}/${path}`);
      expect(res.status, `${path} ${id}`).toBe(409);
      expect(res.body.error.code).toBe('INVALID_LISTING_STATE');
    }
  });

  it("someone else's listing → 404 (never reveals it), unknown → 404, guest → 401, bad id → 400", async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const { cookie } = await loggedInUser();
    for (const path of ['reserve', 'make-available']) {
      expect((await api(cookie).post(`/api/listings/${listing.id}/${path}`)).status).toBe(404);
      expect((await api(cookie).post(`/api/listings/${UNKNOWN_ID}/${path}`)).status).toBe(404);
      expect((await api().post(`/api/listings/${listing.id}/${path}`)).status).toBe(401);
      expect((await api(cookie).post(`/api/listings/xyz/${path}`)).status).toBe(400);
    }
    expect(await statusOf(listing.id)).toBe('AVAILABLE');
  });
});

describe('F05 sell', () => {
  it('sells to a buyer who chatted: SOLD, buyer + soldAt stored, buyer told "to you", others told "sold"', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id, { status: 'RESERVED' });
    const buyer = await createUser();
    const fan = await createUser();
    await makeConversation(listing.id, buyer.id);
    await makeFavorite(fan.id, listing.id);

    const res = await api(cookie)
      .post(`/api/listings/${listing.id}/sell`)
      .send({ buyerId: buyer.id });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('SOLD');
    expect(res.body.buyerId).toBeUndefined();
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect([row.status, row.buyerId]).toEqual(['SOLD', buyer.id]);
    expect(row.soldAt).not.toBeNull();

    const toBuyer = await prisma.notification.findMany({ where: { userId: buyer.id } });
    expect(toBuyer.map((n) => n.type)).toEqual(['LISTING_SOLD_TO_YOU']);
    const toFan = await prisma.notification.findMany({ where: { userId: fan.id } });
    expect(toFan.map((n) => n.type)).toEqual(['LISTING_SOLD']);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);
  });

  it('"sold outside jotia" (buyerId null): SOLD without buyer, no SOLD_TO_YOU', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const res = await api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: null });
    expect(res.status).toBe(200);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect([row.status, row.buyerId]).toEqual(['SOLD', null]);
    expect(await prisma.notification.count({ where: { type: 'LISTING_SOLD_TO_YOU' } })).toBe(0);
  });

  it('a buyer without a conversation about THIS listing → 400 INVALID_BUYER, nothing changes', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const other = await makeListing(user.id);
    const stranger = await createUser();
    const chattedElsewhere = await createUser();
    await makeConversation(other.id, chattedElsewhere.id);
    for (const buyerId of [stranger.id, chattedElsewhere.id, user.id, UNKNOWN_ID]) {
      const res = await api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId });
      expect(res.status, buyerId).toBe(400);
      expect(res.body.error.code).toBe('INVALID_BUYER');
    }
    expect(await statusOf(listing.id)).toBe('AVAILABLE');
  });

  it('a deleted buyer is refused (INVALID_BUYER)', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const buyer = await createUser();
    await makeConversation(listing.id, buyer.id);
    await prisma.user.update({ where: { id: buyer.id }, data: { deletedAt: new Date() } });
    const res = await api(cookie)
      .post(`/api/listings/${listing.id}/sell`)
      .send({ buyerId: buyer.id });
    expect(res.status).toBe(400);
  });

  it('already SOLD or REMOVED → 409; not mine → 404; guest → 401; garbage → 4xx', async () => {
    const { user, cookie } = await loggedInUser();
    const sold = await makeListing(user.id, { status: 'SOLD' });
    const removed = await makeListing(user.id, { status: 'REMOVED' });
    for (const id of [sold.id, removed.id]) {
      const res = await api(cookie).post(`/api/listings/${id}/sell`).send({ buyerId: null });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_LISTING_STATE');
    }
    const theirs = await makeListing((await createUser()).id);
    expect(
      (await api(cookie).post(`/api/listings/${theirs.id}/sell`).send({ buyerId: null })).status,
    ).toBe(404);
    expect(
      (await api().post(`/api/listings/${theirs.id}/sell`).send({ buyerId: null })).status,
    ).toBe(401);
    const mine = await makeListing(user.id);
    for (const body of [{}, { buyerId: 'x' }, { buyerId: null, extra: 1 }]) {
      expect((await api(cookie).post(`/api/listings/${mine.id}/sell`).send(body)).status).toBe(400);
    }
    await expectGarbageRejected((body) =>
      api(cookie)
        .post(`/api/listings/${mine.id}/sell`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect(await statusOf(mine.id)).toBe('AVAILABLE');
  });

  it('two simultaneous sells: exactly one 200 and one 409', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const [a, b] = await Promise.all([
      api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: null }),
      api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: null }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await statusOf(listing.id)).toBe('SOLD');
  });

  it('two sells to different buyers at once: one wins, the stored buyer is the winner', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const x = await createUser();
    const y = await createUser();
    await makeConversation(listing.id, x.id);
    await makeConversation(listing.id, y.id);
    const [a, b] = await Promise.all([
      api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: x.id }),
      api(cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: y.id }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const winner = a.status === 200 ? x.id : y.id;
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).buyerId).toBe(
      winner,
    );
    // Only the winner got "sold to you".
    const toYou = await prisma.notification.findMany({ where: { type: 'LISTING_SOLD_TO_YOU' } });
    expect(toYou.map((n) => n.userId)).toEqual([winner]);
  });
});

describe('F05 buyer-candidates', () => {
  it('lists the people who chatted about the listing (not deleted), owner only', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const a = await createUser();
    const gone = await createUser();
    await makeConversation(listing.id, a.id);
    await makeConversation(listing.id, gone.id);
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const res = await api(cookie).get(`/api/listings/${listing.id}/buyer-candidates`);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ id: a.id, username: a.username, avatarUrl: null }]);

    const other = await loggedInUser();
    expect(
      (await api(other.cookie).get(`/api/listings/${listing.id}/buyer-candidates`)).status,
    ).toBe(404);
    expect((await api().get(`/api/listings/${listing.id}/buyer-candidates`)).status).toBe(401);
    expect((await api(cookie).get(`/api/listings/${UNKNOWN_ID}/buyer-candidates`)).status).toBe(
      404,
    );
  });
});

describe('F05 DELETE /api/listings/:id (seller removes)', () => {
  it('REMOVED, favorites deleted, photos deleted; favoriters + chatters were told BEFORE', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const fan = await createUser();
    const chatter = await createUser();
    await makeFavorite(fan.id, listing.id);
    await makeConversation(listing.id, chatter.id);

    const res = await api(cookie).delete(`/api/listings/${listing.id}`);
    expect(res.status).toBe(204);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row.status).toBe('REMOVED');
    expect(row.removedById).toBe(user.id);
    expect(row.removedAt).not.toBeNull();
    expect(await prisma.favorite.count({ where: { listingId: listing.id } })).toBe(0);

    // The favoriter still got the notification although the favorite row is gone.
    const notes = await prisma.notification.findMany({ where: { type: 'LISTING_REMOVED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([fan.id, chatter.id].sort());
    expect(notes[0]!.data).toMatchObject({ listingId: listing.id, listingTitle: 'Old bike' });
    // The conversation is kept (read-only chat, F09).
    expect(await prisma.conversation.count({ where: { listingId: listing.id } })).toBe(1);

    // Others: 404. The owner still finds it in /me/listings.
    expect((await api().get(`/api/listings/${listing.id}`)).status).toBe(404);
    const mine = await api(cookie).get('/api/me/listings?status=REMOVED');
    expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([listing.id]);
    expect((await api(cookie).get('/api/me/favorites')).body.total).toBe(0);
  });

  it('works on a RESERVED listing; refused (409) on SOLD / REMOVED; not mine → 404; guest → 401', async () => {
    const { user, cookie } = await loggedInUser();
    const reserved = await makeListing(user.id, { status: 'RESERVED' });
    expect((await api(cookie).delete(`/api/listings/${reserved.id}`)).status).toBe(204);
    for (const status of ['SOLD', 'REMOVED'] as const) {
      const listing = await makeListing(user.id, { status });
      const res = await api(cookie).delete(`/api/listings/${listing.id}`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_LISTING_STATE');
    }
    const theirs = await makeListing((await createUser()).id);
    expect((await api(cookie).delete(`/api/listings/${theirs.id}`)).status).toBe(404);
    expect(await statusOf(theirs.id)).toBe('AVAILABLE');
    expect((await api().delete(`/api/listings/${theirs.id}`)).status).toBe(401);
    expect((await api(cookie).delete('/api/listings/not-a-uuid')).status).toBe(400);
    expect((await api(cookie).delete(`/api/listings/${UNKNOWN_ID}`)).status).toBe(404);
  });

  it('reserve vs remove at the same time: the listing ends REMOVED, no 5xx, a coherent pair of answers', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const [reserve, remove] = await Promise.all([
      api(cookie).post(`/api/listings/${listing.id}/reserve`),
      api(cookie).delete(`/api/listings/${listing.id}`),
    ]);
    expect(await statusOf(listing.id)).toBe('REMOVED');
    expect(remove.status).toBe(204);
    // Either the reserve ran first (200) or it came too late (409): never anything else.
    expect([200, 409]).toContain(reserve.status);
  });

  it('two simultaneous removals: one 204, one 409', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const [a, b] = await Promise.all([
      api(cookie).delete(`/api/listings/${listing.id}`),
      api(cookie).delete(`/api/listings/${listing.id}`),
    ]);
    expect([a.status, b.status].sort()).toEqual([204, 409]);
  });
});
