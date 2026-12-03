import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../../lib/db';
import { AppError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { sha256 } from '../../lib/crypto';
import { config } from '../../lib/config';
import { RateLimiter, rateLimit } from '../../lib/rate-limit';

// Authentication of the public API (design 02 §4): ONLY the `X-API-Key` header.
// The session cookie is never read here (this router is mounted before loadSession, so req.user
// does not even exist): a browser that happens to be logged in cannot be tricked into calling the
// API (no CSRF), and a script cannot be confused with a person.

const invalidKey = () => new AppError(401, 'INVALID_API_KEY', 'Missing or invalid API key');

// lastUsedAt is written at most once a minute per key (never one write per request).
const LAST_USED_EVERY_MS = 60_000;

export async function requireApiKey(req: Request, _res: Response, next: NextFunction) {
  const secret = req.get('x-api-key');
  if (!secret || secret.length > 200) return next(invalidKey());

  // We only know the hash: look the key up by it. An unknown hash and a revoked key look the same.
  const key = await prisma.apiKey.findUnique({
    where: { keyHash: sha256(secret) },
    select: {
      id: true,
      revokedAt: true,
      lastUsedAt: true,
      user: { select: { id: true, username: true, role: true, bannedAt: true, deletedAt: true } },
    },
  });
  if (!key || key.revokedAt || key.user.bannedAt || key.user.deletedAt) return next(invalidKey());

  req.apiUser = { id: key.user.id, username: key.user.username, role: key.user.role };
  req.apiKeyId = key.id;

  const stale = new Date(Date.now() - LAST_USED_EVERY_MS);
  if (!key.lastUsedAt || key.lastUsedAt < stale) {
    // Conditional, so parallel requests of the same key do one write between them.
    await prisma.apiKey
      .updateMany({
        where: { id: key.id, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: stale } }] },
        data: { lastUsedAt: new Date() },
      })
      .catch((error: unknown) => logger.warn({ err: error }, 'could not update lastUsedAt'));
  }
  next();
}

// 60 requests per minute PER KEY (RATE_API_KEY_PER_MIN). Over the limit: 429 RATE_LIMITED with a
// Retry-After header (seconds), added by the error handler.
export const apiKeyLimiter = new RateLimiter(config.RATE_API_KEY_PER_MIN);
export const apiKeyRateLimit = rateLimit(apiKeyLimiter, (req) => req.apiKeyId ?? 'unknown');

// The user making the call, inside a handler behind requireApiKey.
export function apiUser(req: Request) {
  if (!req.apiUser) throw invalidKey();
  return req.apiUser;
}
