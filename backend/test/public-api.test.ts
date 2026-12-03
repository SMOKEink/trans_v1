import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { rm } from 'node:fs/promises';
import request from 'supertest';
import { app } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageQueryRejected, expectGarbageRejected } from './helpers/garbage';
import { loggedInUser } from './helpers/factories';
import { png } from './helpers/images';
import { makeConversation, makeFavorite, makeListing, validListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { uploadLimiter } from '../src/lib/upload';
import { createApiKey } from '../src/modules/api-keys/service';
import { apiKeyLimiter } from '../src/modules/public-api/auth';

const V1 = '/api/public/v1';

beforeEach(async () => {
  apiKeyLimiter.clear();
  uploadLimiter.clear();
  await resetDatabase();
});
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

// Calls as a script would: ONLY the X-API-Key header (no Origin, no cookie).
const call = (key: string | undefined) => {
  const wrap = (method: 'get' | 'post' | 'put' | 'delete') => (url: string) => {
    const req = request(app)[method](V1 + url);
    return key ? req.set('X-API-Key', key) : req;
  };
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), delete: wrap('delete') };
};

// A user with a cookie session AND an API key.
async function userWithKey() {
  const login = await loggedInUser();
  const { key, apiKey } = await createApiKey(login.user.id, 'test');
  return { ...login, key, apiKeyId: apiKey.id };
}

describe('F06 public API authentication', () => {
  it('401 INVALID_API_KEY without a key, with a wrong key, with an empty key', async () => {
    for (const key of [undefined, 'jotia_wrong', '', 'x'.repeat(500)]) {
      const res = await call(key).get('/listings');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_API_KEY');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('accepts a good key, and a revoked key stops working at once', async () => {
    const { key, apiKeyId, cookie } = await userWithKey();
    expect((await call(key).get('/listings')).status).toBe(200);
    await prisma.apiKey.update({ where: { id: apiKeyId }, data: { revokedAt: new Date() } });
    const res = await call(key).get('/listings');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_API_KEY');
    void cookie;
  });

  it('refuses the key of a banned or a deleted owner', async () => {
    const banned = await userWithKey();
    const deleted = await userWithKey();
    await prisma.user.update({ where: { id: banned.user.id }, data: { bannedAt: new Date() } });
    await prisma.user.update({ where: { id: deleted.user.id }, data: { deletedAt: new Date() } });
    expect((await call(banned.key).get('/listings')).status).toBe(401);
    expect((await call(deleted.key).get('/listings')).status).toBe(401);
  });

  it('the session cookie alone is NOT accepted (cookies are ignored)', async () => {
    const { cookie } = await userWithKey();
    const res = await request(app).get(`${V1}/me/listings`).set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_API_KEY');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('a cookie + a key acts as the KEY owner, not the cookie owner', async () => {
    const keyOwner = await userWithKey();
    const cookieOwner = await userWithKey();
    const mine = await makeListing(keyOwner.user.id, { title: 'Key owner item' });
    await makeListing(cookieOwner.user.id, { title: 'Cookie owner item' });
    const res = await request(app)
      .get(`${V1}/me/listings`)
      .set('Cookie', cookieOwner.cookie)
      .set('X-API-Key', keyOwner.key);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([mine.id]);
  });

  it('a key sent as a query parameter is not accepted', async () => {
    const { key } = await userWithKey();
    const res = await request(app).get(`${V1}/listings`).query({ apiKey: key });
    expect(res.status).toBe(401);
  });

  it('updates lastUsedAt, but at most once a minute', async () => {
    const { key, apiKeyId } = await userWithKey();
    expect(
      (await prisma.apiKey.findUniqueOrThrow({ where: { id: apiKeyId } })).lastUsedAt,
    ).toBeNull();
    await call(key).get('/categories');
    const first = (await prisma.apiKey.findUniqueOrThrow({ where: { id: apiKeyId } })).lastUsedAt;
    expect(first).not.toBeNull();
    await call(key).get('/categories');
    const second = (await prisma.apiKey.findUniqueOrThrow({ where: { id: apiKeyId } })).lastUsedAt;
    expect(second?.getTime()).toBe(first?.getTime());
  });

  it('unknown URL under /v1 → JSON 404 (after the key check)', async () => {
    const { key } = await userWithKey();
    expect((await call(key).get('/nothing')).status).toBe(404);
    expect((await call(undefined).get('/nothing')).status).toBe(401);
  });
});

describe('F06 public API rate limit', () => {
  it('request 61 of a minute → 429 RATE_LIMITED with Retry-After; other keys are not affected', async () => {
    const a = await userWithKey();
    const b = await userWithKey();
    for (let i = 0; i < config.RATE_API_KEY_PER_MIN; i++) {
      expect((await call(a.key).get('/categories')).status).toBe(200);
    }
    const res = await call(a.key).get('/categories');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    const wait = Number(res.headers['retry-after']);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
    expect((await call(b.key).get('/categories')).status).toBe(200);
  });
});

describe('F06 public API reads', () => {
  it('GET /listings: same search and filters as the website, visible listings only', async () => {
    const { key, user } = await userWithKey();
    const seller = await loggedInUser();
    await makeListing(seller.user.id, { title: 'Blue bike', price: 300 });
    await makeListing(seller.user.id, { title: 'Sold bike', status: 'SOLD' });
    await makeListing(user.id, { title: 'Removed bike', status: 'REMOVED' });
    const res = await call(key).get('/listings?q=bike&sort=price_asc');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { title: string }) => i.title)).toEqual(['Blue bike']);
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 1 });
    expect(JSON.stringify(res.body)).not.toContain('searchText');
    expect((await call(key).get('/listings?minPrice=500&maxPrice=100')).status).toBe(400);
  });

  it('GET /listings garbage query → clean 4xx', async () => {
    const { key } = await userWithKey();
    await expectGarbageQueryRejected((query) => call(key).get('/listings').query(query));
  });

  it('GET /listings/:id: visible for everybody, the owner also sees own non-visible ones', async () => {
    const owner = await userWithKey();
    const other = await userWithKey();
    const visible = await makeListing(owner.user.id);
    const sold = await makeListing(owner.user.id, { status: 'SOLD' });
    const asOther = await call(other.key).get(`/listings/${visible.id}`);
    expect(asOther.status).toBe(200);
    expect(asOther.body.isOwner).toBe(false);
    expect((await call(owner.key).get(`/listings/${sold.id}`)).body.isOwner).toBe(true);
    expect((await call(other.key).get(`/listings/${sold.id}`)).status).toBe(404);
    expect((await call(other.key).get('/listings/not-a-uuid')).status).toBe(400);
  });

  it('GET /categories: keys only', async () => {
    const { key } = await userWithKey();
    const res = await call(key).get('/categories');
    expect(res.status).toBe(200);
    expect(res.body.categories).toContain('phones');
    expect(res.body.cities).toContain('casablanca');
    expect(res.body.conditions).toContain('GOOD');
  });

  it('GET /me/listings: only mine, any status, with a status filter', async () => {
    const me = await userWithKey();
    const other = await loggedInUser();
    await makeListing(me.user.id, { title: 'A' });
    await makeListing(me.user.id, { title: 'B', status: 'SOLD' });
    await makeListing(other.user.id, { title: 'C' });
    const all = await call(me.key).get('/me/listings');
    expect(all.body.items.map((i: { title: string }) => i.title).sort()).toEqual(['A', 'B']);
    const sold = await call(me.key).get('/me/listings?status=SOLD');
    expect(sold.body.items.map((i: { title: string }) => i.title)).toEqual(['B']);
    expect((await call(me.key).get('/me/listings?status=NOPE')).status).toBe(400);
    await expectGarbageQueryRejected((query) => call(me.key).get('/me/listings').query(query));
  });
});

describe('F06 public API writes', () => {
  it('POST /listings creates for the key owner and the website sees it', async () => {
    const { key, user, cookie } = await userWithKey();
    const res = await call(key).post('/listings').send(validListing);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: validListing.title,
      status: 'AVAILABLE',
      isOwner: true,
    });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.sellerId).toBe(user.id);
    // Visible on the website.
    const web = await request(app).get(`/api/listings/${res.body.id}`).set('Cookie', cookie);
    expect(web.status).toBe(200);
    const search = await request(app).get('/api/listings?q=samsung');
    expect(search.body.items.map((i: { id: string }) => i.id)).toContain(res.body.id);
  });

  it('POST /listings refuses bad input, unknown fields (no mass assignment) and garbage', async () => {
    const { key } = await userWithKey();
    for (const extra of [{ status: 'SOLD' }, { sellerId: 'x' }, { price: -1 }, { title: '' }]) {
      const res = await call(key)
        .post('/listings')
        .send({ ...validListing, ...extra });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    await expectGarbageRejected((body) =>
      call(key)
        .post('/listings')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('PUT /listings/:id replaces every field (full body required)', async () => {
    const { key, user } = await userWithKey();
    const listing = await makeListing(user.id);
    const body = { ...validListing, title: 'New title', price: 999 };
    const res = await call(key).put(`/listings/${listing.id}`).send(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'New title', price: 999, cityKey: 'casablanca' });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row.searchText).toContain('new title');
    // A partial body is refused: PUT is a full replacement.
    const partial = await call(key).put(`/listings/${listing.id}`).send({ price: 1 });
    expect(partial.status).toBe(400);
    await expectGarbageRejected((b) =>
      call(key)
        .put(`/listings/${listing.id}`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(b)),
    );
  });

  it("PUT / DELETE / photos on someone else's listing → 404, nothing changes", async () => {
    const attacker = await userWithKey();
    const victim = await loggedInUser();
    const listing = await makeListing(victim.user.id, { title: 'Mine' });
    expect(
      (await call(attacker.key).put(`/listings/${listing.id}`).send(validListing)).status,
    ).toBe(404);
    expect((await call(attacker.key).delete(`/listings/${listing.id}`)).status).toBe(404);
    const photo = await call(attacker.key)
      .post(`/listings/${listing.id}/photos`)
      .attach('photo', await png(), { filename: 'p.png', contentType: 'image/png' });
    expect(photo.status).toBe(404);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row).toMatchObject({ title: 'Mine', status: 'AVAILABLE' });
  });

  it('PUT on a SOLD listing → 409 LISTING_NOT_EDITABLE', async () => {
    const { key, user } = await userWithKey();
    const listing = await makeListing(user.id, { status: 'SOLD' });
    const res = await call(key).put(`/listings/${listing.id}`).send(validListing);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LISTING_NOT_EDITABLE');
  });

  it('DELETE /listings/:id → REMOVED, favorites deleted, watchers notified; again → 409', async () => {
    const { key, user } = await userWithKey();
    const fan = await loggedInUser();
    const listing = await makeListing(user.id, { title: 'Bye' });
    await makeFavorite(fan.user.id, listing.id);
    await makeConversation(listing.id, fan.user.id);
    const res = await call(key).delete(`/listings/${listing.id}`);
    expect(res.status).toBe(204);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row).toMatchObject({ status: 'REMOVED', removedById: user.id });
    expect(await prisma.favorite.count({ where: { listingId: listing.id } })).toBe(0);
    expect(
      await prisma.notification.count({ where: { userId: fan.user.id, type: 'LISTING_REMOVED' } }),
    ).toBe(1);
    expect((await call(key).delete(`/listings/${listing.id}`)).status).toBe(409);
  });

  it('POST /listings/:id/photos stores a photo, max 5, then 409 PHOTO_LIMIT; DELETE removes one', async () => {
    const { key, user } = await userWithKey();
    const listing = await makeListing(user.id);
    const upload = async () =>
      call(key)
        .post(`/listings/${listing.id}/photos`)
        .attach('photo', await png(), { filename: 'p.png', contentType: 'image/png' });
    const first = await upload();
    expect(first.status).toBe(201);
    expect(first.body.url).toMatch(/^\/uploads\/public\/listings\/.*\.webp$/);
    for (let i = 0; i < 4; i++) expect((await upload()).status).toBe(201);
    const sixth = await upload();
    expect(sixth.status).toBe(409);
    expect(sixth.body.error.code).toBe('PHOTO_LIMIT');

    expect((await call(key).delete(`/listings/${listing.id}/photos/${first.body.id}`)).status).toBe(
      204,
    );
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(4);
    expect((await call(key).delete(`/listings/${listing.id}/photos/${first.body.id}`)).status).toBe(
      404,
    );
  });

  it('photo upload: no file → 400, not an image → 415, wrong field → 400', async () => {
    const { key, user } = await userWithKey();
    const listing = await makeListing(user.id);
    expect((await call(key).post(`/listings/${listing.id}/photos`)).status).toBe(400);
    const text = await call(key)
      .post(`/listings/${listing.id}/photos`)
      .attach('photo', Buffer.from('hello'), { filename: 'a.png', contentType: 'image/png' });
    expect(text.status).toBeGreaterThanOrEqual(400);
    expect(text.status).toBeLessThan(500);
    const wrong = await call(key)
      .post(`/listings/${listing.id}/photos`)
      .attach('file', await png(), { filename: 'p.png', contentType: 'image/png' });
    expect(wrong.status).toBe(400);
  });

  it('every endpoint needs a key (401 without)', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await call(undefined).post('/listings').send(validListing)).status).toBe(401);
    expect((await call(undefined).put(`/listings/${id}`).send(validListing)).status).toBe(401);
    expect((await call(undefined).delete(`/listings/${id}`)).status).toBe(401);
    expect((await call(undefined).post(`/listings/${id}/photos`)).status).toBe(401);
    expect((await call(undefined).delete(`/listings/${id}/photos/${id}`)).status).toBe(401);
    expect((await call(undefined).get(`/listings/${id}`)).status).toBe(401);
    expect((await call(undefined).get('/me/listings')).status).toBe(401);
    expect((await call(undefined).get('/categories')).status).toBe(401);
  });
});
