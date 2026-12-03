import { Prisma } from '../generated/prisma/client';
import { prisma } from './db';
import { serviceUnavailable } from './errors';
import { logger } from './logger';

export type Tx = Prisma.TransactionClient;
type AfterCommit = (callback: () => void | Promise<void>) => void;

// Runs `work` in ONE database transaction.
// - Only database work inside: no file processing, no network calls, no Socket.IO pushes.
//   Anything that must happen after success (e.g. a live push) is registered with `afterCommit`.
// - Limit 5 s (Prisma). PostgreSQL also kills an idle transaction after 10 s.
// - Deadlock / write conflict → the whole transaction is retried ONCE; still failing → 503.
//
//   await transaction(async (tx, afterCommit) => {
//     const listing = await tx.listing.update(...);
//     afterCommit(() => pushToUser(...));
//     return listing;
//   });
export async function transaction<T>(work: (tx: Tx, afterCommit: AfterCommit) => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    const callbacks: (() => void | Promise<void>)[] = [];
    try {
      const result = await prisma.$transaction((tx) => work(tx, (cb) => callbacks.push(cb)), {
        maxWait: 5_000,
        timeout: 5_000,
      });
      for (const callback of callbacks) {
        try {
          await callback();
        } catch (error) {
          // The data is saved; a failed push must not turn the request into an error.
          logger.error({ err: error }, 'after-commit callback failed');
        }
      }
      return result;
    } catch (error) {
      if (!isRetryable(error)) throw error;
      if (attempt >= 2) {
        logger.warn({ err: error }, 'transaction still in conflict after retry');
        throw serviceUnavailable();
      }
    }
  }
}

// Deadlock (40P01), serialization failure (40001) or Prisma's "write conflict" (P2034).
export function isRetryable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2034') return true;
    const text = JSON.stringify(error.meta ?? {}) + error.message;
    return text.includes('40P01') || text.includes('40001') || text.includes('deadlock');
  }
  return false;
}
