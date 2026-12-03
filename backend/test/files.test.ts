import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import sharp from 'sharp';
import {
  deletePrivateFile,
  deletePublicFile,
  detectFileType,
  keepFilesUnlessFails,
  processAvatar,
  processChatFile,
  processListingPhoto,
  storedFilePath,
} from '../src/lib/files';
import { config } from '../src/lib/config';
import { imageBomb, jpegWithExif, png, tinyPdf, webp } from './helpers/images';

beforeEach(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const onDisk = (area: 'public' | 'private', path: string) => existsSync(storedFilePath(area, path));

describe('F03 detectFileType (magic bytes)', () => {
  it('recognises jpeg, png, webp and pdf by their first bytes', async () => {
    expect(detectFileType(await jpegWithExif())).toBe('jpeg');
    expect(detectFileType(await png())).toBe('png');
    expect(detectFileType(await webp())).toBe('webp');
    expect(detectFileType(tinyPdf())).toBe('pdf');
  });

  it.each([
    ['empty', Buffer.alloc(0)],
    ['one byte', Buffer.from([0xff])],
    ['plain text', Buffer.from('hello, I am a picture, trust me')],
    ['a PHP script', Buffer.from('<?php system($_GET["c"]); ?>')],
    ['an HTML page', Buffer.from('<html><script>alert(1)</script></html>')],
    ['RIFF but not WebP (WAV)', Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ')],
    ['truncated PNG signature', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  ])('refuses %s', (_name, buffer) => {
    expect(detectFileType(buffer)).toBeNull();
  });
});

describe('F03 processAvatar', () => {
  it('writes a 256x256 WebP under public/avatars with a random name', async () => {
    const stored = await processAvatar(await png(600, 300));
    expect(stored.path).toMatch(/^avatars\/[0-9a-f-]{36}\.webp$/);
    expect(stored.mime).toBe('image/webp');
    const written = await readFile(storedFilePath('public', stored.path));
    expect(written.length).toBe(stored.size);
    const meta = await sharp(written).metadata();
    expect(meta.format).toBe('webp');
    expect([meta.width, meta.height]).toEqual([256, 256]);
  });

  it('strips EXIF and GPS data', async () => {
    const original = await jpegWithExif();
    expect((await sharp(original).metadata()).exif).toBeDefined(); // the fixture really has EXIF
    const stored = await processAvatar(original);
    const written = await readFile(storedFilePath('public', stored.path));
    expect((await sharp(written).metadata()).exif).toBeUndefined();
    expect(written.includes(Buffer.from('secret-copyright'))).toBe(false);
  });

  it('accepts a WebP input too', async () => {
    const stored = await processAvatar(await webp());
    expect(onDisk('public', stored.path)).toBe(true);
  });

  it('refuses text, PDF and empty files with 415 and writes nothing', async () => {
    for (const bad of [Buffer.from('not a picture'), tinyPdf(), Buffer.alloc(0)]) {
      await expect(processAvatar(bad)).rejects.toMatchObject({ status: 415 });
    }
    expect(existsSync(config.UPLOADS_DIR)).toBe(false);
  });

  it('refuses a fake image: JPEG magic bytes followed by garbage', async () => {
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<?php ?>')]);
    await expect(processAvatar(fake)).rejects.toMatchObject({
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
  });

  it('refuses an image bomb (100 million declared pixels) with 415', async () => {
    const bomb = imageBomb();
    expect(bomb.length).toBeLessThan(200);
    await expect(processAvatar(bomb)).rejects.toMatchObject({ status: 415 });
  });

  it('refuses a truncated image with 415, never a crash', async () => {
    const whole = await png(300, 300);
    await expect(processAvatar(whole.subarray(0, whole.length - 40))).rejects.toMatchObject({
      status: 415,
    });
  });
});

describe('F03 processListingPhoto', () => {
  it('makes a 1600 px max photo and a 400 px thumbnail, never enlarging', async () => {
    const big = await processListingPhoto(await png(2400, 1200));
    expect(big.path).toMatch(/^listings\/[0-9a-f-]{36}\.webp$/);
    expect(big.previewPath).toBe(big.path.replace('.webp', '-thumb.webp'));
    const photo = await sharp(await readFile(storedFilePath('public', big.path))).metadata();
    const thumb = await sharp(
      await readFile(storedFilePath('public', big.previewPath!)),
    ).metadata();
    expect([photo.width, photo.height]).toEqual([1600, 800]);
    expect([thumb.width, thumb.height]).toEqual([400, 200]);

    const small = await processListingPhoto(await png(100, 50));
    const meta = await sharp(await readFile(storedFilePath('public', small.path))).metadata();
    expect([meta.width, meta.height]).toEqual([100, 50]);
  });

  it('respects the EXIF orientation before stripping it', async () => {
    const stored = await processListingPhoto(await jpegWithExif(200, 100, 6)); // rotated 90 degrees
    const meta = await sharp(await readFile(storedFilePath('public', stored.path))).metadata();
    expect([meta.width, meta.height]).toEqual([100, 200]);
    expect(meta.exif).toBeUndefined();
  });

  it('refuses a PDF (listings take pictures only)', async () => {
    await expect(processListingPhoto(tinyPdf())).rejects.toMatchObject({ status: 415 });
  });
});

describe('F03 processChatFile', () => {
  it('stores a picture as WebP + preview in the PRIVATE area', async () => {
    const stored = await processChatFile(await png(2000, 1000));
    expect(stored.path).toMatch(/^attachments\/[0-9a-f-]{36}\.webp$/);
    expect(stored.previewPath).toMatch(/-preview\.webp$/);
    expect(onDisk('private', stored.path)).toBe(true);
    expect(onDisk('public', stored.path)).toBe(false);
  });

  it('stores a PDF as is', async () => {
    const pdf = tinyPdf();
    const stored = await processChatFile(pdf);
    expect(stored.mime).toBe('application/pdf');
    expect(stored.path).toMatch(/\.pdf$/);
    expect(stored.previewPath).toBeNull();
    expect((await readFile(storedFilePath('private', stored.path))).equals(pdf)).toBe(true);
  });

  it('refuses anything else', async () => {
    await expect(processChatFile(Buffer.from('MZ\u0090 an executable'))).rejects.toMatchObject({
      status: 415,
    });
  });
});

describe('F03 delete helpers and the "file first, then DB" rule', () => {
  it('deletePublicFile / deletePrivateFile remove the file and never throw', async () => {
    const avatar = await processAvatar(await png());
    const chat = await processChatFile(tinyPdf());
    await deletePublicFile(avatar.path);
    await deletePrivateFile(chat.path);
    expect(onDisk('public', avatar.path)).toBe(false);
    expect(onDisk('private', chat.path)).toBe(false);
    // already gone, null, empty, or a path trying to escape: no exception
    await expect(deletePublicFile(avatar.path)).resolves.toBeUndefined();
    await expect(deletePublicFile(null)).resolves.toBeUndefined();
    await expect(deletePublicFile('')).resolves.toBeUndefined();
    await expect(deletePublicFile('../../package.json')).resolves.toBeUndefined();
    expect(existsSync('package.json')).toBe(true);
  });

  it('keepFilesUnlessFails deletes the written files when the database work fails', async () => {
    const stored = await processListingPhoto(await png(800, 600));
    await expect(
      keepFilesUnlessFails('public', [stored], async () => {
        throw new Error('database is down');
      }),
    ).rejects.toThrow('database is down');
    expect(onDisk('public', stored.path)).toBe(false);
    expect(onDisk('public', stored.previewPath!)).toBe(false);
  });

  it('keepFilesUnlessFails keeps the files and returns the result when the database work works', async () => {
    const stored = await processAvatar(await png());
    const result = await keepFilesUnlessFails('public', [stored], async () => 42);
    expect(result).toBe(42);
    expect(onDisk('public', stored.path)).toBe(true);
  });
});
