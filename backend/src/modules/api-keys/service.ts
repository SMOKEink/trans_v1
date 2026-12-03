import { API_KEY_PREFIX, LIMITS, type ApiKeyDto, type CreatedApiKeyDto } from '@jotia/shared';
import { prisma } from '../../lib/db';
import { AppError, notFound } from '../../lib/errors';
import { randomToken, sha256 } from '../../lib/crypto';
import { notify } from '../../lib/notify';
import { transaction } from '../../lib/transaction';
import { toApiKeyDto } from './dto';

// Business rules of API keys (design 02 §4, §5, A3). No HTTP here.
//
// A key looks like  jotia_<43 random characters>.  We keep only its SHA-256 hash (like a password,
// but a fast hash is enough: the secret is random, nobody can guess it) and its first 12 characters
// (`prefix`) so the owner can tell their keys apart. The full secret is returned ONCE, at creation.

const PREFIX_LENGTH = 12;

// The owner's keys, newest first (revoked ones stay in the list as history).
export async function listApiKeys(userId: string): Promise<ApiKeyDto[]> {
  const rows = await prisma.apiKey.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return rows.map(toApiKeyDto);
}

export async function createApiKey(userId: string, name: string): Promise<CreatedApiKeyDto> {
  const secret = `${API_KEY_PREFIX}${randomToken(32)}`;
  const row = await transaction(async (tx, afterCommit) => {
    // At most 3 ACTIVE keys. The check is "count, then insert", so two parallel requests could both
    // count 2 and both insert. Locking the owner's row makes them queue: the second one counts
    // after the first one has committed (design 02 §5 rule 3).
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const active = await tx.apiKey.count({ where: { userId, revokedAt: null } });
    if (active >= LIMITS.apiKeysPerUser) {
      throw new AppError(409, 'API_KEY_LIMIT', 'Too many active API keys');
    }
    const created = await tx.apiKey.create({
      data: { userId, name, prefix: secret.slice(0, PREFIX_LENGTH), keyHash: sha256(secret) },
    });
    // Security alert (no password re-confirmation for keys: the owner is told instead, design A3).
    await notify(tx, afterCommit, {
      userIds: [userId],
      type: 'API_KEY_CREATED',
      data: { name: created.name },
    });
    return created;
  });
  return { key: secret, apiKey: toApiKeyDto(row) };
}

// Revoking is final. A conditional update ("set revokedAt where it is still null") means two
// parallel revokes notify once. Someone else's key, or an unknown one: 404.
// Revoking a key that is already revoked answers 204 again (idempotent DELETE), no second alert.
export async function revokeApiKey(userId: string, id: string): Promise<void> {
  await transaction(async (tx, afterCommit) => {
    const key = await tx.apiKey.findFirst({ where: { id, userId }, select: { name: true } });
    if (!key) throw notFound();
    const { count } = await tx.apiKey.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) return; // already revoked
    await notify(tx, afterCommit, {
      userIds: [userId],
      type: 'API_KEY_REVOKED',
      data: { name: key.name },
    });
  });
}
