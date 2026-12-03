import { readFile } from 'node:fs/promises';
import type { StatusDto } from '@jotia/shared';
import { config } from '../../lib/config';
import { prisma } from '../../lib/db';
import { getIo } from '../../lib/socket';

// What the public /status page shows. No secret, no personal data, no file names or paths.

const DB_TIMEOUT_MS = 2_000;

// "SELECT 1" with a short timeout: a stuck database must not freeze the status page.
async function databaseStatus(): Promise<'ok' | 'error'> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS);
    });
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    return 'ok';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
}

// last-success.json is written by the backup container ONLY after a complete backup.
// Missing file, unreadable file or garbage inside → null ("no backup yet"), never an error.
export async function readLastBackup(
  path = config.BACKUP_STATUS_FILE,
): Promise<StatusDto['lastBackup']> {
  try {
    const data: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (typeof data !== 'object' || data === null) return null;
    const { finishedAt, sizeBytes } = data as Record<string, unknown>;
    if (typeof finishedAt !== 'string' || Number.isNaN(Date.parse(finishedAt))) return null;
    if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes < 0) return null;
    return { finishedAt: new Date(finishedAt).toISOString(), sizeBytes };
  } catch {
    return null;
  }
}

export async function getStatus(): Promise<StatusDto> {
  const [database, lastBackup] = await Promise.all([databaseStatus(), readLastBackup()]);
  return {
    backend: 'ok',
    database,
    liveConnections: getIo()?.engine.clientsCount ?? 0,
    lastBackup,
  };
}
