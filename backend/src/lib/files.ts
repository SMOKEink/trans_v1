import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { config } from './config';
import { unsupportedMediaType } from './errors';
import { logger } from './logger';

// The ONE module that touches uploaded files (design §2). Avatars (F03), listing photos (F05) and
// chat attachments (F09) all go through here. To move to S3 later, only this file changes.
//
// Layout under UPLOADS_DIR:
//   public/avatars/<uuid>.webp          served by nginx at /uploads/public/avatars/...
//   public/listings/<uuid>.webp (+ <uuid>-thumb.webp)
//   private/attachments/<uuid>.webp|pdf (+ <uuid>-preview.webp)   NOT known to nginx: only through the API
// The database stores the path RELATIVE to public/ or private/ (e.g. "avatars/<uuid>.webp").
//
// Order rule: process + write the file with NO transaction open, then do the short DB write; if the
// DB write fails, delete the file (keepFilesUnlessFails). Delete = DB row first, then the file.

export type FileKind = 'jpeg' | 'png' | 'webp' | 'pdf';
export type Area = 'public' | 'private';

export interface StoredFile {
  path: string; // relative path to store in the database
  previewPath: string | null; // thumbnail / preview (listing and chat pictures), else null
  mime: string;
  size: number; // bytes of the main file
}

// Image bomb protection: a tiny file can declare billions of pixels. Above this, sharp refuses to
// decode it and we answer 415. 40 million pixels = a 6300 x 6300 picture.
export const MAX_INPUT_PIXELS = 40_000_000;

const root = () => resolve(config.UPLOADS_DIR);

// ---------- 1. What is this file REALLY? (magic bytes, written by hand) ----------
// We never trust the file name or the Content-Type sent by the browser: both are free text.

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  buffer.length >= offset + bytes.length && bytes.every((b, i) => buffer[offset + i] === b);

export function detectFileType(buffer: Buffer): FileKind | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  // WebP: "RIFF" + 4 size bytes + "WEBP"
  if (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // "%PDF-"
  return null;
}

// ---------- 2. Images: decode, rotate, resize, re-encode to WebP ----------
// Re-encoding throws away everything that was not pixels: EXIF (GPS position, camera), embedded
// scripts, trailing data. Whatever the visitor sent, what we store is a clean WebP we made.

// `.rotate()` applies the EXIF orientation BEFORE the metadata is dropped (phone photos stay upright).
async function toWebp(buffer: Buffer, size: number, mode: 'cover' | 'inside'): Promise<Buffer> {
  try {
    return await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize(size, size, { fit: mode, withoutEnlargement: mode === 'inside' })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    // Corrupt picture, too many pixels, truncated file…: the visitor's problem, a clean 415.
    throw unsupportedMediaType();
  }
}

function requireImage(buffer: Buffer): void {
  const kind = detectFileType(buffer);
  if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') throw unsupportedMediaType();
}

// ---------- 3. Writing and deleting ----------

// Never lets a path escape the uploads folder (defense in depth: our own paths are always UUIDs).
function absolutePath(area: Area, relativePath: string): string {
  const base = join(root(), area);
  const full = resolve(base, relativePath);
  if (!full.startsWith(base + sep)) throw new Error('path outside the uploads folder');
  return full;
}

async function writeNew(area: Area, relativePath: string, data: Buffer) {
  const full = absolutePath(area, relativePath);
  await mkdir(dirname(full), { recursive: true }); // folders are created on demand
  await writeFile(full, data, { flag: 'wx' }); // 'wx': never overwrite an existing file
}

async function deleteFile(area: Area, relativePath: string | null | undefined) {
  if (!relativePath) return;
  try {
    await rm(absolutePath(area, relativePath), { force: true });
  } catch (error) {
    // A leftover file is not worth failing the request: log it, a cleanup can remove it later.
    logger.warn({ err: error, area, path: relativePath }, 'could not delete file');
  }
}

// Both never throw. Call them AFTER the database row is gone / updated.
export const deletePublicFile = (path: string | null | undefined) => deleteFile('public', path);
export const deletePrivateFile = (path: string | null | undefined) => deleteFile('private', path);

// Writes the main file and its optional preview; if the second write fails, the first is removed.
async function writeSet(
  area: Area,
  folder: string,
  main: { data: Buffer; ext: string; mime: string },
  preview: { data: Buffer; suffix: string } | null,
): Promise<StoredFile> {
  const id = randomUUID();
  const path = `${folder}/${id}.${main.ext}`;
  const previewPath = preview ? `${folder}/${id}-${preview.suffix}.webp` : null;
  try {
    await writeNew(area, path, main.data);
    if (preview && previewPath) await writeNew(area, previewPath, preview.data);
  } catch (error) {
    await deleteFile(area, path);
    await deleteFile(area, previewPath);
    throw error;
  }
  return { path, previewPath, mime: main.mime, size: main.data.length };
}

// ---------- 4. What the features call ----------

// Avatar: 256 x 256 square (centered crop), public.
export async function processAvatar(buffer: Buffer): Promise<StoredFile> {
  requireImage(buffer);
  const data = await toWebp(buffer, 256, 'cover');
  return writeSet('public', 'avatars', { data, ext: 'webp', mime: 'image/webp' }, null);
}

// Listing photo: at most 1600 px on the long side + a 400 px thumbnail, public.
export async function processListingPhoto(buffer: Buffer): Promise<StoredFile> {
  requireImage(buffer);
  const [data, thumb] = await Promise.all([
    toWebp(buffer, 1600, 'inside'),
    toWebp(buffer, 400, 'inside'),
  ]);
  return writeSet(
    'public',
    'listings',
    { data, ext: 'webp', mime: 'image/webp' },
    { data: thumb, suffix: 'thumb' },
  );
}

// Chat attachment: picture (1600 px + 400 px preview) or PDF (stored as is), PRIVATE.
export async function processChatFile(buffer: Buffer): Promise<StoredFile> {
  const kind = detectFileType(buffer);
  if (kind === null) throw unsupportedMediaType();
  if (kind === 'pdf') {
    const main = { data: buffer, ext: 'pdf', mime: 'application/pdf' };
    return writeSet('private', 'attachments', main, null);
  }
  const [data, preview] = await Promise.all([
    toWebp(buffer, 1600, 'inside'),
    toWebp(buffer, 400, 'inside'),
  ]);
  return writeSet(
    'private',
    'attachments',
    { data, ext: 'webp', mime: 'image/webp' },
    { data: preview, suffix: 'preview' },
  );
}

// "Write the file first, then the DB": if the database work fails, the new files are deleted so no
// orphan stays on disk. Usage:
//   const stored = await processAvatar(buffer);
//   await keepFilesUnlessFails('public', [stored], () => transaction(...));
export async function keepFilesUnlessFails<T>(
  area: Area,
  files: Pick<StoredFile, 'path' | 'previewPath'>[],
  databaseWork: () => Promise<T>,
): Promise<T> {
  try {
    return await databaseWork();
  } catch (error) {
    for (const file of files) {
      await deleteFile(area, file.path);
      await deleteFile(area, file.previewPath);
    }
    throw error;
  }
}

// Absolute path of a stored file (for a route that sends a private file, and for tests).
export const storedFilePath = (area: Area, relativePath: string) =>
  absolutePath(area, relativePath);
