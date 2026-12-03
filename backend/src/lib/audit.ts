import type { Prisma } from '../generated/prisma/client';
import type { Tx } from './transaction';

// Every moderator / admin action is written to the audit log, in the SAME transaction as the action
// (if the action is rolled back, so is its log line). Nobody reads private chats, so chats never appear.
// `action` is a short code (e.g. USER_BANNED, ROLE_CHANGED, LISTING_REMOVED, TWO_FACTOR_RESET);
// `details` holds non-secret facts (old/new role, reason, edited fields) — never passwords or codes.
export async function audit(
  tx: Tx,
  entry: {
    actorId: string;
    action: string;
    targetUserId?: string;
    targetListingId?: string;
    details?: Prisma.InputJsonObject;
  },
) {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      targetUserId: entry.targetUserId,
      targetListingId: entry.targetListingId,
      details: entry.details ?? {},
    },
  });
}
