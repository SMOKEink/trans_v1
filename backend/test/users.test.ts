import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import sharp from 'sharp';
import { api } from './helpers/http';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { imageBomb, jpegWithExif, png, tinyPdf } from './helpers/images';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { storedFilePath } from '../src/lib/files';
import { uploadLimiter } from '../src/lib/upload';

beforeEach(() => uploadLimiter.clear());
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const avatarOnDisk = (avatarUrl: string) =>
  existsSync(storedFilePath('public', avatarUrl.replace('/uploads/public/', '')));

async function uploadAvatar(cookie: string, data: Buffer, filename = 'me.png', type = 'image/png') {
  return api(cookie)
    .put('/api/users/me/avatar')
    .attach('avatar', data, { filename, contentType: type });
}

describe('F03 PATCH /api/users/me', () => {
  it('changes the bio (trimmed) and the username, and stores them', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie)
      .patch('/api/users/me')
      .send({ bio: '  I sell old books.  ', username: '  NewName.1 ' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ username: 'newname.1', bio: 'I sell old books.' });
    expect(res.body.email).toBe(user.email);
    expect(res.body.passwordHash).toBeUndefined();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect([row.username, row.bio]).toEqual(['newname.1', 'I sell old books.']);
  });

  it('can empty the bio', async () => {
    const { cookie } = await loggedInUser();
    await api(cookie).patch('/api/users/me').send({ bio: 'hello' });
    const res = await api(cookie).patch('/api/users/me').send({ bio: '   ' });
    expect(res.status).toBe(200);
    expect(res.body.bio).toBe('');
  });

  it('keeping my own username is fine; the old public URL gives 404 after a rename', async () => {
    const { cookie, user } = await loggedInUser();
    expect(
      (await api(cookie).patch('/api/users/me').send({ username: user.username })).status,
    ).toBe(200);
    const oldName = user.username;
    await api(cookie).patch('/api/users/me').send({ username: 'brandnewname' });
    expect((await api().get(`/api/users/${oldName}`)).status).toBe(404);
    expect((await api().get('/api/users/brandnewname')).status).toBe(200);
  });

  it('USERNAME_TAKEN (409, also on the field), case-insensitive', async () => {
    const other = await createUser();
    const { cookie } = await loggedInUser();
    const res = await api(cookie)
      .patch('/api/users/me')
      .send({ username: other.username.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USERNAME_TAKEN');
    expect(res.body.error.fields.username).toBe('USERNAME_TAKEN');
  });

  it('refuses invalid usernames, a too long bio, an empty body and unknown fields (400)', async () => {
    const { cookie } = await loggedInUser();
    const bad: unknown[] = [
      { username: 'ab' },
      { username: 'admin-guy' },
      { username: 'deleted-1' },
      { username: '1abc' },
      { bio: 'x'.repeat(301) },
      {},
      { role: 'ADMIN' },
      { email: 'x@y.ma' },
      { username: 'valid.name', avatarPath: 'x' },
    ];
    for (const body of bad) {
      const res = await api(cookie)
        .patch('/api/users/me')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('two users taking the same new name at once: one 200, one 409', async () => {
    const [a, b] = [await loggedInUser(), await loggedInUser()];
    const results = await Promise.all([
      api(a.cookie).patch('/api/users/me').send({ username: 'race-winner' }),
      api(b.cookie).patch('/api/users/me').send({ username: 'race-winner' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.user.count({ where: { username: 'race-winner' } })).toBe(1);
  });

  it('401 for guests', async () => {
    expect((await api().patch('/api/users/me').send({ bio: 'x' })).status).toBe(401);
  });

  it('garbage bodies: always a clean 4xx', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .patch('/api/users/me')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });
});

describe('F03 PUT/DELETE /api/users/me/avatar', () => {
  it('uploads a picture: 256x256 WebP on disk, path in the DB, url in the answer', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await uploadAvatar(cookie, await png(500, 300));
    expect(res.status).toBe(200);
    expect(res.body.avatarUrl).toMatch(/^\/uploads\/public\/avatars\/[0-9a-f-]{36}\.webp$/);
    expect(res.body.avatarPath).toBeUndefined();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.avatarPath).toBe(res.body.avatarUrl.replace('/uploads/public/', ''));
    const meta = await sharp(storedFilePath('public', row.avatarPath!)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 256, 256]);
  });

  it('the file name and Content-Type sent by the browser do not matter (real type is checked)', async () => {
    const { cookie } = await loggedInUser();
    // a real PNG named .exe with a lying type: accepted, because its bytes are a PNG
    expect((await uploadAvatar(cookie, await png(), 'virus.exe', 'text/plain')).status).toBe(200);
    // text named .png with an image type: refused
    const fake = await uploadAvatar(cookie, Buffer.from('<?php echo 1; ?>'), 'a.png', 'image/png');
    expect(fake.status).toBe(415);
    expect(fake.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('strips EXIF from what is stored', async () => {
    const { cookie } = await loggedInUser();
    const res = await uploadAvatar(cookie, await jpegWithExif(), 'p.jpg', 'image/jpeg');
    const path = res.body.avatarUrl.replace('/uploads/public/', '');
    expect((await sharp(storedFilePath('public', path)).metadata()).exif).toBeUndefined();
  });

  it('replacing deletes the old file; removing deletes the file and goes back to null', async () => {
    const { user, cookie } = await loggedInUser();
    const first = await uploadAvatar(cookie, await png());
    const second = await uploadAvatar(cookie, await png(80, 80, '#000000'));
    expect(avatarOnDisk(first.body.avatarUrl)).toBe(false);
    expect(avatarOnDisk(second.body.avatarUrl)).toBe(true);

    const removed = await api(cookie).delete('/api/users/me/avatar');
    expect(removed.status).toBe(200);
    expect(removed.body.avatarUrl).toBeNull();
    expect(avatarOnDisk(second.body.avatarUrl)).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).avatarPath).toBeNull();
    // removing again is harmless
    expect((await api(cookie).delete('/api/users/me/avatar')).status).toBe(200);
  });

  it('a refused upload leaves the current avatar untouched', async () => {
    const { cookie } = await loggedInUser();
    const ok = await uploadAvatar(cookie, await png());
    expect((await uploadAvatar(cookie, tinyPdf(), 'a.pdf', 'application/pdf')).status).toBe(415);
    expect((await uploadAvatar(cookie, imageBomb())).status).toBe(415);
    expect(avatarOnDisk(ok.body.avatarUrl)).toBe(true);
    expect((await api(cookie).get('/api/auth/me')).body.avatarUrl).toBe(ok.body.avatarUrl);
  });

  it('image bomb → 415 (not 500)', async () => {
    const { cookie } = await loggedInUser();
    const res = await uploadAvatar(cookie, imageBomb());
    expect(res.status).toBe(415);
  });

  it('more than 5 MB → 413 PAYLOAD_TOO_LARGE', async () => {
    const { cookie } = await loggedInUser();
    const big = Buffer.concat([await png(), Buffer.alloc(5 * 1024 * 1024)]);
    const res = await uploadAvatar(cookie, big);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('garbage uploads: no file, wrong field name, two files, extra text field, broken body → 4xx', async () => {
    const { cookie } = await loggedInUser();
    const file = await png();

    const wrongName = await api(cookie)
      .put('/api/users/me/avatar')
      .attach('photo', file, { filename: 'a.png', contentType: 'image/png' });
    expect([wrongName.status, wrongName.body.error.code]).toEqual([400, 'UNEXPECTED_FILE']);

    const two = await api(cookie)
      .put('/api/users/me/avatar')
      .attach('avatar', file, { filename: 'a.png', contentType: 'image/png' })
      .attach('avatar', file, { filename: 'b.png', contentType: 'image/png' });
    expect([two.status, two.body.error.code]).toEqual([400, 'UNEXPECTED_FILE']);

    const field = await api(cookie)
      .put('/api/users/me/avatar')
      .field('role', 'ADMIN')
      .attach('avatar', file, { filename: 'a.png', contentType: 'image/png' });
    expect(field.status).toBe(400);

    const none = await api(cookie)
      .put('/api/users/me/avatar')
      .set('Content-Type', 'multipart/form-data; boundary=xyz')
      .send('--xyz--\r\n');
    expect([none.status, none.body.error.code]).toEqual([400, 'FILE_REQUIRED']);

    const broken = await api(cookie)
      .put('/api/users/me/avatar')
      .set('Content-Type', 'multipart/form-data; boundary=xyz')
      .send('--xyz\r\nContent-Disposition: form-data; name="avatar"; filename="a.png"\r\n\r\nabc');
    expect(broken.status).toBeGreaterThanOrEqual(400);
    expect(broken.status).toBeLessThan(500);

    const noBoundary = await api(cookie)
      .put('/api/users/me/avatar')
      .set('Content-Type', 'multipart/form-data')
      .send('garbage');
    expect([noBoundary.status, noBoundary.body.error.code]).toEqual([400, 'INVALID_UPLOAD']);

    await expectGarbageRejected((body) =>
      api(cookie)
        .put('/api/users/me/avatar')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('401 for guests (both methods)', async () => {
    const res = await api()
      .put('/api/users/me/avatar')
      .attach('avatar', await png(), 'a.png');
    expect(res.status).toBe(401);
    expect((await api().delete('/api/users/me/avatar')).status).toBe(401);
  });

  it('rate limit: too many uploads → 429 with Retry-After, per user', async () => {
    const { cookie } = await loggedInUser();
    const other = await loggedInUser();
    const limit = config.RATE_UPLOAD_PER_MIN;
    const me = (await api(cookie).get('/api/auth/me')).body.id as string;
    for (let i = 0; i < limit; i++) uploadLimiter.hit(me);
    const blocked = await api(cookie)
      .put('/api/users/me/avatar')
      .attach('avatar', await png(), 'a.png');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    const fine = await api(other.cookie)
      .put('/api/users/me/avatar')
      .attach('avatar', await png(), 'a.png');
    expect(fine.status).toBe(200);
  });
});

describe('F03 GET /api/users/:username (public profile)', () => {
  it('shows only public data to a guest: no email, no role, no listings leak', async () => {
    const { user, cookie } = await loggedInUser();
    await api(cookie).patch('/api/users/me').send({ bio: 'Hello there' });
    const res = await api().get(`/api/users/${user.username}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      ['avatarUrl', 'bio', 'id', 'listings', 'memberSince', 'rating', 'username'].sort(),
    );
    expect(res.body).toMatchObject({
      id: user.id,
      username: user.username,
      bio: 'Hello there',
      avatarUrl: null,
      rating: { average: null, count: 0 },
      listings: [],
    });
    expect(new Date(res.body.memberSince).getTime()).toBe(user.createdAt.getTime());
    expect(JSON.stringify(res.body)).not.toContain(user.email!);
  });

  it('is case-insensitive and shows the avatar url', async () => {
    const { user, cookie } = await loggedInUser({ username: 'camelcase.user' });
    const up = await uploadAvatar(cookie, await png());
    const res = await api().get('/api/users/CamelCase.User');
    expect(res.status).toBe(200);
    expect(res.body.avatarUrl).toBe(up.body.avatarUrl);
    expect(res.body.id).toBe(user.id);
  });

  it('404 for unknown, deleted and banned users (same answer)', async () => {
    const deleted = await createUser();
    await prisma.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    const banned = await createUser();
    await prisma.user.update({
      where: { id: banned.id },
      data: { bannedAt: new Date(), banReason: 'spam' },
    });
    for (const name of ['nobody-here', deleted.username, banned.username]) {
      const res = await api().get(`/api/users/${name}`);
      expect([res.status, res.body.error.code]).toEqual([404, 'NOT_FOUND']);
    }
  });

  it('odd usernames in the URL → clean 4xx, never 500', async () => {
    for (const name of [
      'x'.repeat(200),
      '%00',
      'a%20b',
      '..%2f..%2fetc',
      "'%20OR%201=1",
      '%E0%A4%A',
    ]) {
      const res = await api().get(`/api/users/${name}`);
      expect(res.status, name).toBeGreaterThanOrEqual(400);
      expect(res.status, name).toBeLessThan(500);
    }
  });

  it('"me" is not a profile (routes /me/* do not collide)', async () => {
    expect((await api().get('/api/users/me')).status).toBe(404);
  });
});
