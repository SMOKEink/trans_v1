import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api } from './helpers/http';
import { config } from '../src/lib/config';
import { prisma } from '../src/lib/db';

let dir: string;
const original = config.BACKUP_STATUS_FILE;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jotia-status-'));
  config.BACKUP_STATUS_FILE = join(dir, 'last-success.json');
});

afterEach(async () => {
  config.BACKUP_STATUS_FILE = original;
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe('F17 GET /api/status', () => {
  it('is public and answers backend ok, database ok, a connection count and the last backup', async () => {
    await writeFile(
      config.BACKUP_STATUS_FILE,
      JSON.stringify({
        finishedAt: '2026-12-01T03:00:05Z',
        file: 'jotia-20261201-030005.tar.gz',
        sizeBytes: 123456,
      }),
    );
    const res = await api().get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      backend: 'ok',
      database: 'ok',
      liveConnections: 0,
      lastBackup: { finishedAt: '2026-12-01T03:00:05.000Z', sizeBytes: 123456 },
    });
  });

  it('has no backup when the file is missing', async () => {
    const res = await api().get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body.lastBackup).toBeNull();
  });

  it.each([
    ['not JSON', 'oops {'],
    ['a JSON array', '[1,2]'],
    ['null', 'null'],
    ['a bad date', '{"finishedAt":"yesterday","sizeBytes":1}'],
    ['a missing size', '{"finishedAt":"2026-12-01T03:00:05Z"}'],
    ['a negative size', '{"finishedAt":"2026-12-01T03:00:05Z","sizeBytes":-5}'],
  ])('treats %s as "no backup", never a 500', async (_name, content) => {
    await writeFile(config.BACKUP_STATUS_FILE, content);
    const res = await api().get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body.lastBackup).toBeNull();
  });

  it('reports database "error" (still 200) when the database does not answer', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('connection refused'));
    const res = await api().get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('error');
    expect(res.body.backend).toBe('ok');
  });

  it('leaks no file name, path or secret', async () => {
    await writeFile(
      config.BACKUP_STATUS_FILE,
      JSON.stringify({
        finishedAt: '2026-12-01T03:00:05Z',
        file: 'jotia-20261201-030005.tar.gz',
        sizeBytes: 10,
        password: 'hunter2',
      }),
    );
    const res = await api().get('/api/status');
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('tar.gz');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain(dir);
    expect(Object.keys(res.body).sort()).toEqual([
      'backend',
      'database',
      'lastBackup',
      'liveConnections',
    ]);
  });
});
