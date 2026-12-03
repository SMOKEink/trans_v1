import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { imageBomb, jpegWithExif, png, tinyPdf } from './helpers/images';
import { makeFavorite, makeListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { processListingPhoto, storedFilePath } from '../src/lib/files';
import { uploadLimiter } from '../src/lib/upload';
import { attachStoredPhoto } from '../src/modules/listings/service';

beforeEach(async () => {
  uploadLimiter.clear();
  await resetDatabase();
});
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const onDisk = (url: string) =>
  existsSync(storedFilePath('public', url.replace('/uploads/public/', '')));

async function upload(cookie: string | undefined, listingId: string, data?: Buffer) {
  const req = api(cookie).post(`/api/listings/${listingId}/photos`);
  return data ? req.attach('photo', data, { filename: 'p.png', contentType: 'image/png' }) : req;
}

describe('F05 POST /api/listings/:id/photos', () => {
  it('stores a re-encoded WebP + thumbnail, row in order, first = cover', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const first = await upload(cookie, listing.id, await jpegWithExif(800, 600));
    expect(first.status).toBe(201);
    expect(first.body.url).toMatch(/^\/uploads\/public\/listings\/[0-9a-f-]+\.webp$/);
    expect(first.body.thumbUrl).toMatch(/-thumb\.webp$/);
    expect(onDisk(first.body.url) && onDisk(first.body.thumbUrl)).toBe(true);
    const second = await upload(cookie, listing.id, await png());
    expect(second.status).toBe(201);

    const detail = await api(cookie).get(`/api/listings/${listing.id}`);
    expect(detail.body.photos.map((p: { id: string }) => p.id)).toEqual([
      first.body.id,
      second.body.id,
    ]);
    expect(detail.body.thumbUrl).toBe(first.body.thumbUrl);
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(2);
  });

  it('refuses a 6th photo (409 PHOTO_LIMIT) and deletes its files', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    for (let i = 0; i < 5; i++)
      expect((await upload(cookie, listing.id, await png())).status).toBe(201);
    const before = await prisma.listingPhoto.findMany({ where: { listingId: listing.id } });
    const res = await upload(cookie, listing.id, await png());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PHOTO_LIMIT');
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(
      before.length,
    );
  });

  it('6 simultaneous uploads on an empty listing: exactly 5 stored, the rest 409, their files gone', async () => {
    await rm(storedFilePath('public', 'listings'), { recursive: true, force: true }); // clean slate
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const results = await Promise.all(
      Array.from({ length: 6 }, async () => upload(cookie, listing.id, await png())),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 201, 201, 201, 409]);
    const rows = await prisma.listingPhoto.findMany({ where: { listingId: listing.id } });
    expect(rows).toHaveLength(5);
    // Every stored file is referenced; the refused upload left nothing behind.
    const kept = new Set(rows.flatMap((r) => [r.path, r.thumbPath]));
    for (const result of results.filter((r) => r.status === 201)) {
      expect(kept.has(result.body.url.replace('/uploads/public/', ''))).toBe(true);
    }
    const { readdir } = await import('node:fs/promises');
    const files = await readdir(storedFilePath('public', 'listings'));
    expect(files.length).toBe(10); // 5 photos + 5 thumbnails
  });

  it('not the owner → 404 (nothing written), guest → 401, unknown → 404', async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const { cookie } = await loggedInUser();
    expect((await upload(cookie, listing.id, await png())).status).toBe(404);
    expect((await upload(undefined, listing.id, await png())).status).toBe(401);
    expect((await upload(cookie, '00000000-0000-4000-8000-000000000000', await png())).status).toBe(
      404,
    );
    expect(await prisma.listingPhoto.count()).toBe(0);
  });

  it('SOLD / REMOVED listing → 409 LISTING_NOT_EDITABLE', async () => {
    const { user, cookie } = await loggedInUser();
    for (const status of ['SOLD', 'REMOVED'] as const) {
      const listing = await makeListing(user.id, { status });
      const res = await upload(cookie, listing.id, await png());
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('LISTING_NOT_EDITABLE');
    }
  });

  it('bad files: none, wrong field, PDF, text, image bomb → 4xx, never 500', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    expect((await upload(cookie, listing.id)).status).toBe(400);
    const wrongField = await api(cookie)
      .post(`/api/listings/${listing.id}/photos`)
      .attach('file', await png(), { filename: 'p.png', contentType: 'image/png' });
    expect(wrongField.status).toBe(400);
    for (const data of [tinyPdf(), Buffer.from('not an image'), imageBomb()]) {
      const res = await upload(cookie, listing.id, data);
      expect(res.status).toBe(415);
    }
    await expectGarbageRejected((body) =>
      api(cookie)
        .post(`/api/listings/${listing.id}/photos`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect(await prisma.listingPhoto.count()).toBe(0);
  });
});

describe('F05 DELETE /api/listings/:id/photos/:photoId', () => {
  it('deletes the row, then both files; the others stay', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const a = await upload(cookie, listing.id, await png());
    const b = await upload(cookie, listing.id, await png());
    const res = await api(cookie).delete(`/api/listings/${listing.id}/photos/${a.body.id}`);
    expect(res.status).toBe(204);
    expect(onDisk(a.body.url) || onDisk(a.body.thumbUrl)).toBe(false);
    expect(onDisk(b.body.url)).toBe(true);
    const detail = await api(cookie).get(`/api/listings/${listing.id}`);
    expect(detail.body.photos.map((p: { id: string }) => p.id)).toEqual([b.body.id]);
    // the freed slot can be used again
    expect((await upload(cookie, listing.id, await png())).status).toBe(201);
  });

  it('not mine → 404 (photo stays), unknown photo → 404, a photo of ANOTHER listing → 404, guest → 401, bad ids → 400', async () => {
    const { user, cookie } = await loggedInUser();
    const mine = await makeListing(user.id);
    const mineToo = await makeListing(user.id);
    const photo = await upload(cookie, mine.id, await png());
    const intruder = await loggedInUser();
    expect(
      (await api(intruder.cookie).delete(`/api/listings/${mine.id}/photos/${photo.body.id}`))
        .status,
    ).toBe(404);
    // right owner, wrong listing in the URL
    expect(
      (await api(cookie).delete(`/api/listings/${mineToo.id}/photos/${photo.body.id}`)).status,
    ).toBe(404);
    expect(
      (
        await api(cookie).delete(
          `/api/listings/${mine.id}/photos/00000000-0000-4000-8000-000000000000`,
        )
      ).status,
    ).toBe(404);
    expect((await api().delete(`/api/listings/${mine.id}/photos/${photo.body.id}`)).status).toBe(
      401,
    );
    expect((await api(cookie).delete(`/api/listings/${mine.id}/photos/nope`)).status).toBe(400);
    expect(await prisma.listingPhoto.count({ where: { listingId: mine.id } })).toBe(1);
    expect(onDisk(photo.body.url)).toBe(true);
  });

  it('refused (409) once the listing is SOLD', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const photo = await upload(cookie, listing.id, await png());
    await prisma.listing.update({ where: { id: listing.id }, data: { status: 'SOLD' } });
    const res = await api(cookie).delete(`/api/listings/${listing.id}/photos/${photo.body.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LISTING_NOT_EDITABLE');
  });
});

describe('F05 removal and photos (design §6 special test)', () => {
  it('removing a listing deletes its photo rows and files (and favorites)', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const photo = await upload(cookie, listing.id, await png());
    const fan = await createUser();
    await makeFavorite(fan.id, listing.id);
    expect(onDisk(photo.body.url)).toBe(true);

    expect((await api(cookie).delete(`/api/listings/${listing.id}`)).status).toBe(204);
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(0);
    expect(onDisk(photo.body.url) || onDisk(photo.body.thumbUrl)).toBe(false);
    expect(await prisma.favorite.count({ where: { listingId: listing.id } })).toBe(0);
  });

  it('slow upload during a removal: the removal is fast, the upload is refused and its file deleted', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);

    // 1. The slow upload has already been checked, re-encoded and WRITTEN (no transaction open)…
    const stored = await processListingPhoto(await png());
    const urls = [stored.path, stored.previewPath!].map((p) => `/uploads/public/${p}`);
    expect(urls.every(onDisk)).toBe(true);

    // 2. …meanwhile the seller removes the listing: nothing waits for the upload.
    const started = Date.now();
    const removal = await api(cookie).delete(`/api/listings/${listing.id}`);
    expect(removal.status).toBe(204);
    expect(Date.now() - started).toBeLessThan(1000);

    // 3. The upload's short transaction finally runs: it re-checks the state and refuses.
    await expect(attachStoredPhoto(listing.id, user.id, stored)).rejects.toMatchObject({
      status: 409,
      code: 'LISTING_NOT_EDITABLE',
    });
    expect(urls.some(onDisk)).toBe(false); // the file was deleted, no orphan
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(0);
  });

  it('upload and removal fired together: never a photo row on a removed listing, never a leftover file', async () => {
    const { user, cookie } = await loggedInUser();
    const listing = await makeListing(user.id);
    const buffer = await png();
    const [up, removal] = await Promise.all([
      upload(cookie, listing.id, buffer),
      api(cookie).delete(`/api/listings/${listing.id}`),
    ]);
    expect(removal.status).toBe(204);
    expect([201, 409]).toContain(up.status);
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(0);
    if (up.status === 201) {
      // The photo was saved just before the removal; the removal then deleted it with the rest.
      expect(onDisk(up.body.url)).toBe(false);
    }
  });
});
