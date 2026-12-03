import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './helpers/http';
import { expectGarbageQueryRejected, expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import {
  makeConversation,
  makeFavorite,
  makeFriends,
  makeListing,
  validListing,
} from './helpers/listings';
import { prisma } from '../src/lib/db';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('F05 POST /api/listings', () => {
  it('creates a listing (201), stores it for the logged-in seller with a normalized searchText', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).post('/api/listings').send(validListing);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Téléphone Samsung A52',
      price: 1500,
      status: 'AVAILABLE',
      isOwner: true,
      photos: [],
      thumbUrl: null,
    });
    expect(res.body.seller.username).toBe(user.username);
    // Mapping function: no internal fields.
    for (const key of ['sellerId', 'searchText', 'buyerId', 'removedReason']) {
      expect(res.body[key]).toBeUndefined();
    }
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.sellerId).toBe(user.id);
    expect(row.searchText).toBe('telephone samsung a52 tres bon etat, avec chargeur.');
  });

  it('trims text and refuses bad values (400, codes per field)', async () => {
    const { cookie } = await loggedInUser();
    const ok = await api(cookie)
      .post('/api/listings')
      .send({ ...validListing, title: '  Hello  ', price: 0 });
    expect(ok.status).toBe(201);
    expect(ok.body.title).toBe('Hello');

    const bad: Record<string, unknown>[] = [
      { title: '   ' },
      { title: 'x'.repeat(81) },
      { description: '' },
      { description: 'x'.repeat(2001) },
      { price: -1 },
      { price: 10_000_001 },
      { price: 1.5 },
      { price: '100' },
      { negotiable: 'yes' },
      { condition: 'BROKEN' },
      { categoryKey: 'cars' },
      { cityKey: 'paris' },
      { status: 'SOLD' }, // mass assignment
      { sellerId: '00000000-0000-4000-8000-000000000000' },
    ];
    for (const patch of bad) {
      const res = await api(cookie)
        .post('/api/listings')
        .send({ ...validListing, ...patch });
      expect(res.status, JSON.stringify(patch)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    const missing = await api(cookie).post('/api/listings').send({ title: 'only a title' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields.price).toBeDefined();
  });

  it('survives garbage input (4xx, never 500)', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/listings')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('401 for guests', async () => {
    const res = await api().post('/api/listings').send(validListing);
    expect(res.status).toBe(401);
  });

  it("tells the seller's friends (LISTING_CREATED), nobody else", async () => {
    const { user, cookie } = await loggedInUser();
    const friend = await createUser();
    const stranger = await createUser();
    await makeFriends(user.id, friend.id);
    const res = await api(cookie).post('/api/listings').send(validListing);
    const notes = await prisma.notification.findMany({ where: { type: 'LISTING_CREATED' } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ userId: friend.id, actorId: user.id });
    expect(notes[0]!.data).toEqual({ listingId: res.body.id, listingTitle: validListing.title });
    expect(notes.some((n) => n.userId === stranger.id)).toBe(false);
  });
});

describe('F05 GET /api/listings/:id', () => {
  it('guests see an available listing with photos, seller summary and flags', async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    await prisma.listingPhoto.createMany({
      data: [
        { listingId: listing.id, path: 'listings/a.webp', thumbPath: 'listings/a-thumb.webp' },
        { listingId: listing.id, path: 'listings/b.webp', thumbPath: 'listings/b-thumb.webp' },
      ],
    });
    const fan = await createUser();
    await makeFavorite(fan.id, listing.id);
    const res = await api().get(`/api/listings/${listing.id}`);
    expect(res.status).toBe(200);
    expect(res.body.photos).toHaveLength(2);
    expect(res.body.photos[0].url).toMatch(/^\/uploads\/public\/listings\/.*\.webp$/);
    expect(res.body.thumbUrl).toBe(res.body.photos[0].thumbUrl);
    expect(res.body).toMatchObject({ isOwner: false, isFavorite: false, favoriteCount: 1 });
    expect(res.body.seller).toEqual({
      id: seller.id,
      username: seller.username,
      avatarUrl: null,
      memberSince: seller.createdAt.toISOString(),
    });
    expect(JSON.stringify(res.body)).not.toContain(seller.email!);
  });

  it('a logged-in viewer gets isFavorite', async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const { user, cookie } = await loggedInUser();
    await makeFavorite(user.id, listing.id);
    const res = await api(cookie).get(`/api/listings/${listing.id}`);
    expect(res.body.isFavorite).toBe(true);
  });

  it('SOLD and REMOVED listings: 404 for others (guests too), visible to the owner', async () => {
    const { user: seller, cookie: sellerCookie } = await loggedInUser();
    const other = await loggedInUser();
    for (const status of ['SOLD', 'REMOVED'] as const) {
      const listing = await makeListing(seller.id, { status });
      expect((await api().get(`/api/listings/${listing.id}`)).status).toBe(404);
      expect((await api(other.cookie).get(`/api/listings/${listing.id}`)).status).toBe(404);
      const own = await api(sellerCookie).get(`/api/listings/${listing.id}`);
      expect(own.status).toBe(200);
      expect(own.body).toMatchObject({ status, isOwner: true });
    }
  });

  it('banned and deleted sellers: their listings give 404', async () => {
    const banned = await createUser();
    const deleted = await createUser();
    const a = await makeListing(banned.id);
    const b = await makeListing(deleted.id);
    expect((await api().get(`/api/listings/${a.id}`)).status).toBe(200);
    await prisma.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    await prisma.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    expect((await api().get(`/api/listings/${a.id}`)).status).toBe(404);
    expect((await api().get(`/api/listings/${b.id}`)).status).toBe(404);
  });

  it('unknown id → 404, malformed id → 400', async () => {
    expect((await api().get(`/api/listings/${UNKNOWN_ID}`)).status).toBe(404);
    const res = await api().get('/api/listings/not-a-uuid');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('F05 PATCH /api/listings/:id', () => {
  it('the owner edits; searchText follows title + description', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const res = await api(cookie)
      .patch(`/api/listings/${listing.id}`)
      .send({ title: 'Vélo de Ville', description: 'Presque neuf' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'Vélo de Ville', description: 'Presque neuf' });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row.searchText).toBe('velo de ville presque neuf');
    // a partial update keeps the other fields
    await api(cookie).patch(`/api/listings/${listing.id}`).send({ cityKey: 'agadir' });
    const after = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect([after.title, after.cityKey, after.searchText]).toEqual([
      'Vélo de Ville',
      'agadir',
      'velo de ville presque neuf',
    ]);
  });

  it("someone else's listing → 404 and nothing changes; guests → 401", async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const { cookie } = await loggedInUser();
    const res = await api(cookie).patch(`/api/listings/${listing.id}`).send({ price: 1 });
    expect(res.status).toBe(404);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).price).toBe(100);
    expect((await api().patch(`/api/listings/${listing.id}`).send({ price: 1 })).status).toBe(401);
  });

  it('a SOLD or REMOVED listing cannot be edited (409 LISTING_NOT_EDITABLE)', async () => {
    const { user, cookie } = await loggedInUser();
    for (const status of ['SOLD', 'REMOVED'] as const) {
      const listing = await makeListing(user.id, { status });
      const res = await api(cookie).patch(`/api/listings/${listing.id}`).send({ price: 5 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('LISTING_NOT_EDITABLE');
    }
  });

  it('a RESERVED listing can be edited', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id, { status: 'RESERVED' });
    expect((await api(cookie).patch(`/api/listings/${listing.id}`).send({ price: 5 })).status).toBe(
      200,
    );
  });

  it('refuses empty bodies, unknown fields, status/seller changes and garbage', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const bodies = [{}, { status: 'SOLD' }, { sellerId: user.id }, { price: -3 }, { title: '' }];
    for (const body of bodies) {
      const res = await api(cookie).patch(`/api/listings/${listing.id}`).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    await expectGarbageRejected((body) =>
      api(cookie)
        .patch(`/api/listings/${listing.id}`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('a price change tells favoriters + chatters (grouped per listing); same price tells nobody', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id, { price: 100 });
    const fan = await createUser();
    const chatter = await createUser();
    const stranger = await createUser();
    await makeFavorite(fan.id, listing.id);
    await makeConversation(listing.id, chatter.id);

    await api(cookie)
      .patch(`/api/listings/${listing.id}`)
      .send({ price: 100, title: 'Same price' });
    expect(await prisma.notification.count({ where: { type: 'LISTING_PRICE_CHANGED' } })).toBe(0);

    await api(cookie).patch(`/api/listings/${listing.id}`).send({ price: 80 });
    await api(cookie).patch(`/api/listings/${listing.id}`).send({ price: 60 });
    const notes = await prisma.notification.findMany({ where: { type: 'LISTING_PRICE_CHANGED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([fan.id, chatter.id].sort());
    expect(notes.some((n) => n.userId === stranger.id || n.userId === user.id)).toBe(false);
    for (const note of notes) {
      expect(note.groupKey).toBe(`listing:${listing.id}`);
      expect(note.data).toMatchObject({ oldPrice: 80, newPrice: 60 });
    }
  });
});

describe('F05 GET /api/listings (public list)', () => {
  beforeEach(async () => {
    await prisma.listingPhoto.deleteMany();
    await prisma.favorite.deleteMany();
    await prisma.conversation.deleteMany();
    await prisma.listing.deleteMany();
  });

  it('lists only visible listings, newest first, paginated, guests allowed', async () => {
    const seller = await createUser();
    const banned = await createUser();
    await prisma.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    const now = Date.now();
    const old = await makeListing(seller.id, { title: 'old', createdAt: new Date(now - 3000) });
    const reserved = await makeListing(seller.id, {
      title: 'reserved',
      status: 'RESERVED',
      createdAt: new Date(now - 2000),
    });
    const fresh = await makeListing(seller.id, { title: 'fresh', createdAt: new Date(now - 1000) });
    await makeListing(seller.id, { status: 'SOLD' });
    await makeListing(seller.id, { status: 'REMOVED' });
    await makeListing(banned.id, { title: 'banned seller' });

    const all = await api().get('/api/listings');
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ page: 1, pageSize: 20, total: 3 });
    expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([
      fresh.id,
      reserved.id,
      old.id,
    ]);

    const page2 = await api().get('/api/listings?pageSize=2&page=2');
    expect(page2.body.items.map((i: { id: string }) => i.id)).toEqual([old.id]);
    expect(page2.body.total).toBe(3);
  });

  it('same createdAt: the id breaks the tie, so pages never repeat a listing', async () => {
    const seller = await createUser();
    const same = new Date();
    for (let i = 0; i < 5; i++) await makeListing(seller.id, { createdAt: same });
    const pages = [1, 2, 3].map((page) => api().get(`/api/listings?pageSize=2&page=${page}`));
    const ids = (await Promise.all(pages)).flatMap((r) =>
      r.body.items.map((i: { id: string }) => i.id),
    );
    expect(new Set(ids).size).toBe(5);
  });

  it('rejects garbage query strings (4xx)', async () => {
    await expectGarbageQueryRejected((query) => api().get('/api/listings').query(query));
  });
});

describe('F05 /api/me/listings', () => {
  it("shows my listings in every state, filters by status, hides other people's", async () => {
    const { user, cookie } = await loggedInUser();
    const other = await createUser();
    await makeListing(user.id, { status: 'AVAILABLE' });
    await makeListing(user.id, { status: 'SOLD' });
    await makeListing(user.id, { status: 'REMOVED' });
    await makeListing(other.id);
    const all = await api(cookie).get('/api/me/listings');
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    const removed = await api(cookie).get('/api/me/listings?status=REMOVED');
    expect(removed.body.items.map((i: { status: string }) => i.status)).toEqual(['REMOVED']);
  });

  it('401 for guests, 400 for garbage', async () => {
    expect((await api().get('/api/me/listings')).status).toBe(401);
    const { cookie } = await loggedInUser();
    await expectGarbageQueryRejected((query) => api(cookie).get('/api/me/listings').query(query));
    expect((await api(cookie).get('/api/me/listings?status=DELETED')).status).toBe(400);
  });
});

describe('F05 favorites', () => {
  it('PUT is idempotent, DELETE too; /me/favorites lists only still-visible listings', async () => {
    const seller = await createUser();
    const a = await makeListing(seller.id, { title: 'a' });
    const b = await makeListing(seller.id, { title: 'b' });
    const { user, cookie } = await loggedInUser();

    expect((await api(cookie).put(`/api/listings/${a.id}/favorite`)).status).toBe(204);
    expect((await api(cookie).put(`/api/listings/${a.id}/favorite`)).status).toBe(204);
    await api(cookie).put(`/api/listings/${b.id}/favorite`);
    expect(await prisma.favorite.count({ where: { userId: user.id } })).toBe(2);

    await prisma.listing.update({ where: { id: b.id }, data: { status: 'SOLD' } });
    const list = await api(cookie).get('/api/me/favorites');
    expect(list.status).toBe(200);
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([a.id]);
    expect(list.body.total).toBe(1);

    expect((await api(cookie).delete(`/api/listings/${a.id}/favorite`)).status).toBe(204);
    expect((await api(cookie).delete(`/api/listings/${a.id}/favorite`)).status).toBe(204);
    expect(await prisma.favorite.count({ where: { userId: user.id, listingId: a.id } })).toBe(0);
  });

  it('refuses your own listing (400), non-visible listings (404), malformed ids (400), guests (401)', async () => {
    const { user, cookie } = await loggedInUser();
    const own = await makeListing(user.id);
    const res = await api(cookie).put(`/api/listings/${own.id}/favorite`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CANNOT_FAVORITE_OWN');

    const seller = await createUser();
    const sold = await makeListing(seller.id, { status: 'SOLD' });
    expect((await api(cookie).put(`/api/listings/${sold.id}/favorite`)).status).toBe(404);
    expect((await api(cookie).put(`/api/listings/${UNKNOWN_ID}/favorite`)).status).toBe(404);
    expect((await api(cookie).put('/api/listings/nope/favorite')).status).toBe(400);
    expect((await api().put(`/api/listings/${own.id}/favorite`)).status).toBe(401);
    expect((await api().get('/api/me/favorites')).status).toBe(401);
  });

  it('garbage query on /me/favorites → 4xx', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageQueryRejected((query) => api(cookie).get('/api/me/favorites').query(query));
  });
});

describe('F05 public profile listings', () => {
  it("the profile shows the seller's visible listings only", async () => {
    const seller = await createUser();
    const visible = await makeListing(seller.id, { title: 'visible' });
    await makeListing(seller.id, { status: 'SOLD' });
    const res = await api().get(`/api/users/${seller.username}`);
    expect(res.status).toBe(200);
    expect(res.body.listings.map((l: { id: string }) => l.id)).toEqual([visible.id]);
  });
});
