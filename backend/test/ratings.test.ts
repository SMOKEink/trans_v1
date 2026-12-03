import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/db';
import { resetDatabase } from './helpers/db';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { api } from './helpers/http';
import { makeConversation, makeListing } from './helpers/listings';

beforeEach(resetDatabase);

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
type Session = Awaited<ReturnType<typeof loggedInUser>>;

// A seller and a buyer; the listing is SOLD to the buyer through the REAL sell route.
async function soldScene() {
  const seller = await loggedInUser();
  const buyer = await loggedInUser();
  const listing = await makeListing(seller.user.id, { title: 'Old bike' });
  await makeConversation(listing.id, buyer.user.id);
  const sold = await api(seller.cookie)
    .post(`/api/listings/${listing.id}/sell`)
    .send({ buyerId: buyer.user.id });
  expect(sold.status).toBe(200);
  return { seller, buyer, listing };
}

const rate = (who: Session | undefined, listingId: string, body: unknown) =>
  api(who?.cookie)
    .post(`/api/listings/${listingId}/rating`)
    .send(body as object);

describe('F16 POST /api/listings/:id/rating', () => {
  it('the buyer rates: 201, row saved, seller notified', async () => {
    const { seller, buyer, listing } = await soldScene();
    const res = await rate(buyer, listing.id, { stars: 4, comment: '  Nice seller  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ stars: 4, comment: 'Nice seller' });
    expect(Object.keys(res.body).sort()).toEqual(['comment', 'createdAt', 'id', 'stars']);

    const row = await prisma.rating.findUniqueOrThrow({ where: { listingId: listing.id } });
    expect(row).toMatchObject({
      raterId: buyer.user.id,
      sellerId: seller.user.id,
      stars: 4,
      comment: 'Nice seller',
    });
    const notes = await prisma.notification.findMany({ where: { type: 'RATING_RECEIVED' } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ userId: seller.user.id, actorId: buyer.user.id });
    expect(notes[0]!.data).toEqual({ listingId: listing.id, listingTitle: 'Old bike', stars: 4 });
  });

  it('comment is optional; an empty or blank comment is stored as null', async () => {
    const a = await soldScene();
    expect((await rate(a.buyer, a.listing.id, { stars: 5 })).body.comment).toBeNull();
    const b = await soldScene();
    expect(
      (await rate(b.buyer, b.listing.id, { stars: 1, comment: '   ' })).body.comment,
    ).toBeNull();
  });

  it('garbage: stars 0 / 6 / 2.5 / "5" / missing, long comment, unknown fields → 400, nothing saved', async () => {
    const { buyer, listing } = await soldScene();
    const bad: unknown[] = [
      { stars: 0 },
      { stars: 6 },
      { stars: 2.5 },
      { stars: '5' },
      { stars: -1 },
      {},
      { comment: 'no stars' },
      { stars: 5, comment: 'x'.repeat(501) },
      { stars: 5, comment: 42 },
      { stars: 5, raterId: buyer.user.id },
      { stars: 5, sellerId: buyer.user.id },
    ];
    for (const body of bad) {
      const res = await rate(buyer, listing.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    await expectGarbageRejected((body) =>
      api(buyer.cookie)
        .post(`/api/listings/${listing.id}/rating`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect(await prisma.rating.count()).toBe(0);
    // exactly 500 characters is fine
    expect((await rate(buyer, listing.id, { stars: 5, comment: 'x'.repeat(500) })).status).toBe(
      201,
    );
  });

  it('bad id → 400, unknown listing → 404, guest → 401', async () => {
    const { buyer, listing } = await soldScene();
    expect((await rate(buyer, 'xyz', { stars: 5 })).status).toBe(400);
    expect((await rate(buyer, UNKNOWN_ID, { stars: 5 })).status).toBe(404);
    expect((await rate(undefined, listing.id, { stars: 5 })).status).toBe(401);
    expect(await prisma.rating.count()).toBe(0);
  });

  it('not the buyer: the seller → 403 NOT_THE_BUYER; a stranger → 404 (cannot see a sold listing)', async () => {
    const { seller, listing } = await soldScene();
    const stranger = await loggedInUser();
    const asSeller = await rate(seller, listing.id, { stars: 5 });
    expect(asSeller.status).toBe(403);
    expect(asSeller.body.error.code).toBe('NOT_THE_BUYER');
    expect((await rate(stranger, listing.id, { stars: 5 })).status).toBe(404);
    // another person who chatted about it but was not picked as the buyer
    const chatter = await loggedInUser();
    await makeConversation(listing.id, chatter.user.id);
    expect((await rate(chatter, listing.id, { stars: 5 })).status).toBe(404);
    expect(await prisma.rating.count()).toBe(0);
  });

  it('a listing that is not sold → 409 CANNOT_RATE', async () => {
    const seller = await createUser();
    const buyer = await loggedInUser();
    const listing = await makeListing(seller.id);
    await makeConversation(listing.id, buyer.user.id);
    const res = await rate(buyer, listing.id, { stars: 5 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CANNOT_RATE');
  });

  it('sold outside jotia (no buyer) → nobody can rate: 409 CANNOT_RATE', async () => {
    const seller = await loggedInUser();
    const other = await loggedInUser();
    const listing = await makeListing(seller.user.id);
    await api(seller.cookie).post(`/api/listings/${listing.id}/sell`).send({ buyerId: null });
    // the seller sees the listing; a stranger cannot (404)
    const res = await rate(seller, listing.id, { stars: 5 });
    expect([res.status, res.body.error.code]).toEqual([409, 'CANNOT_RATE']);
    expect((await rate(other, listing.id, { stars: 5 })).status).toBe(404);
    expect(await prisma.rating.count()).toBe(0);
  });

  it('a second rating → 409 ALREADY_RATED, the first one is kept', async () => {
    const { buyer, listing } = await soldScene();
    expect((await rate(buyer, listing.id, { stars: 5 })).status).toBe(201);
    const again = await rate(buyer, listing.id, { stars: 1 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RATED');
    const rows = await prisma.rating.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.stars).toBe(5);
    expect(await prisma.notification.count({ where: { type: 'RATING_RECEIVED' } })).toBe(1);
  });

  it('two requests at the same moment: one 201 and one 409, one row, one notification', async () => {
    const { buyer, listing } = await soldScene();
    const results = await Promise.all([
      rate(buyer, listing.id, { stars: 5 }),
      rate(buyer, listing.id, { stars: 3 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('ALREADY_RATED');
    expect(await prisma.rating.count()).toBe(1);
    expect(await prisma.notification.count({ where: { type: 'RATING_RECEIVED' } })).toBe(1);
  });

  it('the rating is about the SALE: a moderator removing the sold listing does not stop the buyer', async () => {
    const { buyer, listing } = await soldScene();
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const removed = await api(mod.cookie)
      .post(`/api/mod/listings/${listing.id}/remove`)
      .send({ reason: 'Forbidden item' });
    expect(removed.status).toBe(204);
    expect((await rate(buyer, listing.id, { stars: 2 })).status).toBe(201);
    expect(await prisma.rating.count()).toBe(1);
  });

  it('an existing rating stays when a moderator removes the sold listing', async () => {
    const { buyer, listing } = await soldScene();
    await rate(buyer, listing.id, { stars: 5 });
    const mod = await loggedInUser({ role: 'MODERATOR' });
    await api(mod.cookie).post(`/api/mod/listings/${listing.id}/remove`).send({ reason: 'Spam' });
    expect(await prisma.rating.count()).toBe(1);
  });

  it('rating and moderator removal at the same moment: both succeed', async () => {
    const { buyer, listing } = await soldScene();
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const [removed, rated] = await Promise.all([
      api(mod.cookie).post(`/api/mod/listings/${listing.id}/remove`).send({ reason: 'Spam' }),
      rate(buyer, listing.id, { stars: 4 }),
    ]);
    expect(removed.status).toBe(204);
    expect(rated.status).toBe(201);
    expect(await prisma.rating.count()).toBe(1);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe(
      'REMOVED',
    );
  });

  it('a deleted seller: the rating is still accepted (history), without a notification', async () => {
    const { seller, buyer, listing } = await soldScene();
    await prisma.user.update({ where: { id: seller.user.id }, data: { deletedAt: new Date() } });
    expect((await rate(buyer, listing.id, { stars: 3 })).status).toBe(201);
    expect(await prisma.notification.count({ where: { type: 'RATING_RECEIVED' } })).toBe(0);
  });

  it('the CHECK constraint refuses stars outside 1–5 even if the API were bypassed', async () => {
    const { seller, buyer, listing } = await soldScene();
    await expect(
      prisma.rating.create({
        data: { listingId: listing.id, raterId: buyer.user.id, sellerId: seller.user.id, stars: 6 },
      }),
    ).rejects.toThrow();
  });
});

describe('F16 listing detail for the buyer', () => {
  it('the buyer still opens the SOLD listing: canRate true, then myRating after rating', async () => {
    const { seller, buyer, listing } = await soldScene();
    const before = await api(buyer.cookie).get(`/api/listings/${listing.id}`);
    expect(before.status).toBe(200);
    expect([before.body.canRate, before.body.myRating]).toEqual([true, null]);

    await rate(buyer, listing.id, { stars: 4, comment: 'ok' });
    const after = await api(buyer.cookie).get(`/api/listings/${listing.id}`);
    expect(after.body.canRate).toBe(false);
    expect(after.body.myRating).toMatchObject({ stars: 4, comment: 'ok' });

    // the seller and strangers never see canRate / myRating
    const asSeller = await api(seller.cookie).get(`/api/listings/${listing.id}`);
    expect([asSeller.body.canRate, asSeller.body.myRating]).toEqual([false, null]);
    const stranger = await loggedInUser();
    expect((await api(stranger.cookie).get(`/api/listings/${listing.id}`)).status).toBe(404);
    expect((await api().get(`/api/listings/${listing.id}`)).status).toBe(404);
  });
});

describe('F16 profile average + GET /api/users/:username/ratings', () => {
  async function rateSale(seller: Session, stars: number, title: string, comment?: string) {
    const buyer = await loggedInUser();
    const listing = await makeListing(seller.user.id, { title });
    await makeConversation(listing.id, buyer.user.id);
    await api(seller.cookie)
      .post(`/api/listings/${listing.id}/sell`)
      .send({ buyerId: buyer.user.id });
    const res = await rate(buyer, listing.id, { stars, comment });
    expect(res.status).toBe(201);
    return { buyer, listing };
  }

  it('5, 4, 4 → average 4.3 (one decimal), count 3; none → null / 0', async () => {
    const seller = await loggedInUser({ username: 'amina' });
    const empty = await api().get('/api/users/amina');
    expect(empty.body.rating).toEqual({ average: null, count: 0 });
    await rateSale(seller, 5, 'a');
    await rateSale(seller, 4, 'b');
    await rateSale(seller, 4, 'c');
    const res = await api().get('/api/users/amina');
    expect(res.body.rating).toEqual({ average: 4.3, count: 3 });
  });

  it('public list: newest first, paginated, rater + listing, guests allowed', async () => {
    const seller = await loggedInUser({ username: 'amina' });
    const first = await rateSale(seller, 5, 'first', 'great');
    await rateSale(seller, 2, 'second');
    await rateSale(seller, 3, 'third');
    const page1 = await api().get('/api/users/amina/ratings').query({ pageSize: 2 });
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(page1.body.items.map((i: { listing: { title: string } }) => i.listing.title)).toEqual([
      'third',
      'second',
    ]);
    const page2 = await api().get('/api/users/amina/ratings').query({ pageSize: 2, page: 2 });
    const item = page2.body.items[0];
    expect(item).toMatchObject({
      stars: 5,
      comment: 'great',
      rater: { id: first.buyer.user.id, username: first.buyer.user.username, deleted: false },
      listing: { id: first.listing.id, title: 'first', visible: false }, // sold: not public
    });
    expect(Object.keys(item).sort()).toEqual([
      'comment',
      'createdAt',
      'id',
      'listing',
      'rater',
      'stars',
    ]);
  });

  it('a deleted rater shows as deleted, with no name; the rating stays in the average', async () => {
    const seller = await loggedInUser({ username: 'amina' });
    const { buyer } = await rateSale(seller, 5, 'a');
    await prisma.user.update({ where: { id: buyer.user.id }, data: { deletedAt: new Date() } });
    const res = await api().get('/api/users/amina/ratings');
    expect(res.body.items[0].rater).toEqual({
      id: buyer.user.id,
      username: '',
      avatarUrl: null,
      deleted: true,
    });
    expect((await api().get('/api/users/amina')).body.rating).toEqual({ average: 5, count: 1 });
  });

  it('banned, deleted or unknown seller → 404; garbage query → 400', async () => {
    const seller = await loggedInUser({ username: 'amina' });
    await rateSale(seller, 5, 'a');
    expect((await api().get('/api/users/nobody/ratings')).status).toBe(404);
    for (const query of [{ page: '0' }, { page: 'x' }, { pageSize: '1000' }, { extra: '1' }]) {
      expect((await api().get('/api/users/amina/ratings').query(query)).status).toBe(400);
    }
    expect((await api().get('/api/users/BAD NAME/ratings')).status).toBe(400);
    await prisma.user.update({ where: { id: seller.user.id }, data: { bannedAt: new Date() } });
    expect((await api().get('/api/users/amina/ratings')).status).toBe(404);
    await prisma.user.update({
      where: { id: seller.user.id },
      data: { bannedAt: null, deletedAt: new Date() },
    });
    expect((await api().get('/api/users/amina/ratings')).status).toBe(404);
  });
});
