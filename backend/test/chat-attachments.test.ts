import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { storedFilePath } from '../src/lib/files';
import { uploadLimiter } from '../src/lib/upload';
import { messageLimiter } from '../src/modules/chat/routes';
import { chatPair } from './helpers/chat';
import { resetDatabase } from './helpers/db';
import { api } from './helpers/http';
import { jpegWithExif, png, tinyPdf } from './helpers/images';

beforeEach(async () => {
  uploadLimiter.clear();
  messageLimiter.clear();
  await resetDatabase();
  await rm(config.UPLOADS_DIR, { recursive: true, force: true }); // every test starts with no files
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

type Pair = Awaited<ReturnType<typeof chatPair>>;

const filesOnDisk = async () => {
  try {
    return (await readdir(storedFilePath('private', 'attachments'))).length;
  } catch {
    return 0; // the folder is created on the first upload
  }
};
const onDisk = (path: string) => existsSync(storedFilePath('private', path));

function upload(
  cookie: string | undefined,
  conversationId: string,
  data?: Buffer,
  filename = 'photo.png',
  type = 'image/png',
) {
  const req = api(cookie).post(`/api/conversations/${conversationId}/attachments`);
  return data ? req.attach('file', data, { filename, contentType: type }) : req;
}

async function sendPng(pair: Pair, sender = pair.buyer) {
  const res = await upload(sender.cookie, pair.conversationId, await png(300, 200));
  expect(res.status).toBe(201);
  return res.body as { id: string; attachment: { id: string } };
}

describe('F09 POST /api/conversations/:id/attachments (upload = message)', () => {
  it('image → one message with a WebP + a preview, private files on disk, notification', async () => {
    const pair = await chatPair();
    const res = await upload(
      pair.buyer.cookie,
      pair.conversationId,
      await jpegWithExif(2000, 1000),
      'Mon été.jpg',
      'image/jpeg',
    );
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      senderId: pair.buyer.user.id,
      body: null,
      attachment: {
        mimeType: 'image/webp',
        isImage: true,
        deleted: false,
        originalName: 'Mon été.jpg',
      },
    });
    const dto = res.body.attachment;
    expect(dto.url).toBe(`/api/attachments/${dto.id}`);
    expect(dto.previewUrl).toBe(`/api/attachments/${dto.id}?preview=1`);
    // the DTO never leaks the storage paths
    expect(JSON.stringify(res.body)).not.toMatch(/storagePath|previewPath|\.webp"/);

    const row = await prisma.attachment.findUniqueOrThrow({ where: { id: dto.id } });
    expect(row.storagePath).toMatch(/^attachments\/[0-9a-f-]+\.webp$/);
    expect(row.previewPath).toMatch(/-preview\.webp$/);
    expect(onDisk(row.storagePath) && onDisk(row.previewPath ?? '')).toBe(true);
    const conversation = await prisma.conversation.findUniqueOrThrow({
      where: { id: pair.conversationId },
    });
    expect(conversation.lastMessageAt.toISOString()).toBe(res.body.createdAt);
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: pair.seller.user.id },
    });
    expect(notification.type).toBe('NEW_MESSAGES');
  });

  it('PDF is stored as is (same bytes), without a preview', async () => {
    const pair = await chatPair();
    const pdf = tinyPdf();
    const res = await upload(
      pair.buyer.cookie,
      pair.conversationId,
      pdf,
      'facture.pdf',
      'application/pdf',
    );
    expect(res.status).toBe(201);
    expect(res.body.attachment).toMatchObject({
      mimeType: 'application/pdf',
      isImage: false,
      previewUrl: null,
    });
    const row = await prisma.attachment.findUniqueOrThrow({
      where: { id: res.body.attachment.id },
    });
    expect(row.previewPath).toBeNull();
    expect(await readFile(storedFilePath('private', row.storagePath))).toEqual(pdf);
  });

  it('the real type counts, not the name or Content-Type: text, GIF and disguised files → 415', async () => {
    const pair = await chatPair();
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary');
    for (const [data, name, type] of [
      [Buffer.from('<script>alert(1)</script>'), 'a.png', 'image/png'],
      [gif, 'a.gif', 'image/gif'],
      [gif, 'a.pdf', 'application/pdf'],
      [Buffer.from('PK\x03\x04 zip'), 'a.jpg', 'image/jpeg'],
      [Buffer.from('%PNG-but-not'), 'a.png', 'image/png'],
    ] as const) {
      const res = await upload(pair.buyer.cookie, pair.conversationId, data, name, type);
      expect(res.status, name).toBe(415);
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    }
    expect(await prisma.message.count()).toBe(0);
    expect(await filesOnDisk()).toBe(0);
  });

  it('a file over 5 MB → 413, nothing saved', async () => {
    const pair = await chatPair();
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024)]);
    const res = await upload(
      pair.buyer.cookie,
      pair.conversationId,
      big,
      'big.pdf',
      'application/pdf',
    );
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await prisma.message.count()).toBe(0);
    expect(await filesOnDisk()).toBe(0);
  });

  it('a read-only conversation refuses BEFORE the file is written (no file on disk)', async () => {
    const pair = await chatPair();
    await prisma.listing.update({ where: { id: pair.listing.id }, data: { status: 'REMOVED' } });
    const res = await upload(pair.buyer.cookie, pair.conversationId, await png());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CANNOT_SEND');
    expect(res.body.error.details.reason).toBe('LISTING_REMOVED');
    expect(await filesOnDisk()).toBe(0);
    expect(await prisma.attachment.count()).toBe(0);

    // same rule for a blocked pair
    const other = await chatPair();
    await api(other.seller.cookie).post('/api/blocks').send({ userId: other.buyer.user.id });
    const blocked = await upload(other.buyer.cookie, other.conversationId, await png());
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.details.reason).toBe('BLOCKED');
    expect(await filesOnDisk()).toBe(0);
  });

  it('if the database fails after the file was written, the file is deleted', async () => {
    const pair = await chatPair();
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database down'));
    const res = await upload(pair.buyer.cookie, pair.conversationId, await png());
    expect(res.status).toBe(500);
    expect(await filesOnDisk()).toBe(0);
    expect(await prisma.attachment.count()).toBe(0);
    expect(await prisma.message.count()).toBe(0);
  });

  it('garbage uploads: no file, wrong field, two files, extra text field, broken body → 4xx', async () => {
    const pair = await chatPair();
    const url = `/api/conversations/${pair.conversationId}/attachments`;
    const file = await png();
    const cookie = pair.buyer.cookie;
    const results = [
      await api(cookie).post(url),
      await api(cookie).post(url).attach('photo', file, 'a.png'),
      await api(cookie).post(url).attach('file', file, 'a.png').attach('file', file, 'b.png'),
      await api(cookie).post(url).field('body', 'hi').attach('file', file, 'a.png'),
      await api(cookie)
        .post(url)
        .set('Content-Type', 'multipart/form-data; boundary=xyz')
        .send('--xyz\r\nbroken'),
      await api(cookie).post(url).set('Content-Type', 'multipart/form-data').send('garbage'),
      await api(cookie).post(url).send({ file: 'not a file' }),
    ];
    for (const res of results) {
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(res.body.error.code).toEqual(expect.any(String));
    }
    expect(await prisma.message.count()).toBe(0);
    expect(await filesOnDisk()).toBe(0);
  });

  it('401 for a guest; 404 for a non-member and an unknown conversation; 400 bad id', async () => {
    const pair = await chatPair();
    const file = await png();
    expect((await upload(undefined, pair.conversationId, file)).status).toBe(401);
    expect((await upload(pair.stranger.cookie, pair.conversationId, file)).status).toBe(404);
    expect(
      (await upload(pair.stranger.cookie, '00000000-0000-4000-8000-000000000000', file)).status,
    ).toBe(404);
    expect((await upload(pair.buyer.cookie, 'nope', file)).status).toBe(400);
    expect(await filesOnDisk()).toBe(0);
  });

  it('rate limits: uploads and messages are counted per user (429 + Retry-After)', async () => {
    const pair = await chatPair();
    for (let i = 0; i < 1000; i++) uploadLimiter.hit(pair.buyer.user.id);
    const res = await upload(pair.buyer.cookie, pair.conversationId, await png());
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    uploadLimiter.clear();
    for (let i = 0; i < 1000; i++) messageLimiter.hit(pair.buyer.user.id);
    expect((await upload(pair.buyer.cookie, pair.conversationId, await png())).status).toBe(429);
    expect(await filesOnDisk()).toBe(0);
  });

  it('concurrency: parallel uploads each make one message and one set of files', async () => {
    const pair = await chatPair();
    const file = await png();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => upload(pair.buyer.cookie, pair.conversationId, file)),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await prisma.attachment.count()).toBe(4);
    expect(await filesOnDisk()).toBe(8); // 4 pictures + 4 previews
  });

  it('shows up in the history with its attachment', async () => {
    const pair = await chatPair();
    await sendPng(pair);
    const history = await api(pair.seller.cookie).get(
      `/api/conversations/${pair.conversationId}/messages`,
    );
    expect(history.body.items[0].attachment).toMatchObject({ isImage: true, deleted: false });
    const inbox = await api(pair.seller.cookie).get('/api/conversations');
    expect(inbox.body.items[0].lastMessage).toMatchObject({ body: null, hasAttachment: true });
  });
});

describe('F09 GET /api/attachments/:id (private files)', () => {
  it('the other member gets the file with nosniff + CSP sandbox + inline disposition', async () => {
    const pair = await chatPair();
    const sent = await upload(
      pair.buyer.cookie,
      pair.conversationId,
      await png(),
      'Reçu "été".png',
    );
    const id = sent.body.attachment.id;
    for (const who of [pair.seller, pair.buyer]) {
      const res = await api(who.cookie).get(`/api/attachments/${id}`).buffer(true);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe('sandbox');
      expect(res.headers['cache-control']).toMatch(/^private, max-age=\d+/);
      const disposition = res.headers['content-disposition'] ?? '';
      expect(disposition).toMatch(/^inline; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
      expect(disposition).toContain('Re%C3%A7u%20%C3%A9t%C3%A9');
      expect(disposition).toContain('.webp'); // a PNG was converted: the name says so
      expect(disposition).not.toContain('""');
    }
    const preview = await api(pair.seller.cookie)
      .get(`/api/attachments/${id}?preview=1`)
      .buffer(true);
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toBe('image/webp');
    expect(Number(preview.headers['content-length'])).toBeGreaterThan(0);
  });

  it('a PDF is sent as application/pdf (same hardening headers); its preview → 404', async () => {
    const pair = await chatPair();
    const sent = await upload(
      pair.buyer.cookie,
      pair.conversationId,
      tinyPdf(),
      'a.pdf',
      'application/pdf',
    );
    const id = sent.body.attachment.id;
    const res = await api(pair.seller.cookie).get(`/api/attachments/${id}`).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe('sandbox');
    expect((await api(pair.seller.cookie).get(`/api/attachments/${id}?preview=1`)).status).toBe(
      404,
    );
  });

  it('a third user → 404 (same as unknown), a guest → 401, garbage → 4xx', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    const third = await api(pair.stranger.cookie).get(`/api/attachments/${attachment.id}`);
    const unknown = await api(pair.stranger.cookie).get(
      '/api/attachments/00000000-0000-4000-8000-000000000000',
    );
    expect(third.status).toBe(404);
    expect(third.body).toEqual(unknown.body); // nothing reveals that the file exists
    expect(
      (await api(pair.stranger.cookie).get(`/api/attachments/${attachment.id}?preview=1`)).status,
    ).toBe(404);
    expect((await api().get(`/api/attachments/${attachment.id}`)).status).toBe(401);
    expect((await api(pair.buyer.cookie).get('/api/attachments/not-a-uuid')).status).toBe(400);
    expect(
      (await api(pair.buyer.cookie).get(`/api/attachments/${attachment.id}?preview=2`)).status,
    ).toBe(400);
    expect((await api(pair.buyer.cookie).get(`/api/attachments/${attachment.id}?x=1`)).status).toBe(
      400,
    );
  });

  it('a path traversal cannot happen: nothing in the request chooses the path', async () => {
    const pair = await chatPair();
    const res = await api(pair.buyer.cookie).get('/api/attachments/..%2F..%2Fetc%2Fpasswd');
    expect(res.status).toBe(400);
  });

  it('a missing file on disk is a clean 404, not a 500', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id: attachment.id } });
    await rm(storedFilePath('private', row.storagePath));
    expect((await api(pair.seller.cookie).get(`/api/attachments/${attachment.id}`)).status).toBe(
      404,
    );
  });
});

describe('F09 DELETE /api/attachments/:id', () => {
  it('the sender deletes: row marked, files removed, other member notified, message shows deleted', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id: attachment.id } });
    expect(onDisk(row.storagePath)).toBe(true);

    const res = await api(pair.buyer.cookie).delete(`/api/attachments/${attachment.id}`);
    expect(res.status).toBe(204);
    const after = await prisma.attachment.findUniqueOrThrow({ where: { id: attachment.id } });
    expect(after.deletedAt).not.toBeNull();
    expect(onDisk(row.storagePath)).toBe(false);
    expect(onDisk(row.previewPath ?? '')).toBe(false);
    expect(await filesOnDisk()).toBe(0);

    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: pair.seller.user.id, type: 'CHAT_FILE_DELETED' },
    });
    expect(notification.actorId).toBe(pair.buyer.user.id);
    expect(notification.data).toMatchObject({ conversationId: pair.conversationId });
    expect(
      await prisma.notification.count({
        where: { userId: pair.buyer.user.id, type: 'CHAT_FILE_DELETED' },
      }),
    ).toBe(0);

    const history = await api(pair.seller.cookie).get(
      `/api/conversations/${pair.conversationId}/messages`,
    );
    expect(history.body.items[0].attachment).toMatchObject({
      deleted: true,
      url: null,
      previewUrl: null,
    });
    // downloading a deleted file → 404, for both members
    for (const who of [pair.buyer, pair.seller]) {
      expect((await api(who.cookie).get(`/api/attachments/${attachment.id}`)).status).toBe(404);
    }
    // deleting twice → 404
    expect((await api(pair.buyer.cookie).delete(`/api/attachments/${attachment.id}`)).status).toBe(
      404,
    );
  });

  it('only the sender: the other member and a third user get 404, a guest 401; nothing changes', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    for (const who of [pair.seller, pair.stranger]) {
      expect((await api(who.cookie).delete(`/api/attachments/${attachment.id}`)).status).toBe(404);
    }
    expect((await api().delete(`/api/attachments/${attachment.id}`)).status).toBe(401);
    expect((await api(pair.buyer.cookie).delete('/api/attachments/not-a-uuid')).status).toBe(400);
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id: attachment.id } });
    expect(row.deletedAt).toBeNull();
    expect(await filesOnDisk()).toBe(2);
    expect(await prisma.notification.count({ where: { type: 'CHAT_FILE_DELETED' } })).toBe(0);
  });

  it('the sender can still delete a file in a read-only conversation', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    await prisma.listing.update({ where: { id: pair.listing.id }, data: { status: 'REMOVED' } });
    expect((await api(pair.buyer.cookie).delete(`/api/attachments/${attachment.id}`)).status).toBe(
      204,
    );
  });

  it('concurrency: two simultaneous deletes → one 204, one 404, one notification', async () => {
    const pair = await chatPair();
    const { attachment } = await sendPng(pair);
    const results = await Promise.all([
      api(pair.buyer.cookie).delete(`/api/attachments/${attachment.id}`),
      api(pair.buyer.cookie).delete(`/api/attachments/${attachment.id}`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
    expect(await prisma.notification.count({ where: { type: 'CHAT_FILE_DELETED' } })).toBe(1);
  });
});
