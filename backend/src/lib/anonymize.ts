import { randomBytes } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client';
import { deletePrivateFile, deletePublicFile } from './files';
import { closeUserConnections } from './socket';
import type { Tx } from './transaction';
import { ACTIVE_STATUSES } from '../modules/listings/visible';
import { deletePhotoFiles, removeListingInTransaction } from '../modules/listings/service';

// Deleting an account = ANONYMIZING it (design 01 "Users & accounts"). This is the ONE function used by
// both self-service deletion and the admin "delete user" action.
//
// The row stays (as "Deleted user") so other people's chats, ratings and notifications keep working.
// Wiped: username (→ deleted-<12 hex>), email, password, 42 link, 2FA, bio, avatar, ban reason.
// Deleted rows: sessions, backup codes, API keys, friendships, blocks, favorites, own notifications.
// Their AVAILABLE / RESERVED listings are removed like any removal (watchers told, favorites gone,
// photos deleted); SOLD / REMOVED listings stay as history. Files they sent in chats are marked deleted.
//
// Runs inside the caller's transaction (database work only). Files and sockets are handled after the
// commit through `afterCommit`.
//
// `guard` adds conditions the user must still satisfy at the moment of the update (e.g. "role is
// still below mine"), so a concurrent role change cannot slip through. Returns false when no
// matching, not-yet-deleted user was found (unknown, already deleted, or guard not met).
export async function anonymizeUser(
  tx: Tx,
  afterCommit: (callback: () => void | Promise<void>) => void,
  userId: string,
  guard: Prisma.UserWhereInput = {},
): Promise<boolean> {
  // Lock the row: two simultaneous deletions (or a delete + a role change) queue here.
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
  const user = await tx.user.findFirst({
    where: { id: userId, deletedAt: null, ...guard },
    select: { avatarPath: true },
  });
  if (!user) return false;

  // 1. Active listings: removed through the listings service logic.
  const listings = await tx.listing.findMany({
    where: { sellerId: userId, status: { in: [...ACTIVE_STATUSES] } },
    select: { id: true },
  });
  const photos: { path: string; thumbPath: string }[] = [];
  for (const listing of listings) {
    photos.push(...(await removeListingInTransaction(tx, afterCommit, listing.id, userId)));
  }

  // 2. Files they sent in chats: mark deleted, remember the paths.
  const attachments = await tx.attachment.findMany({
    where: { deletedAt: null, message: { senderId: userId } },
    select: { id: true, storagePath: true, previewPath: true },
  });
  if (attachments.length > 0) {
    await tx.attachment.updateMany({
      where: { id: { in: attachments.map((a) => a.id) } },
      data: { deletedAt: new Date() },
    });
  }

  // 3. Everything that only made sense for a living account.
  await tx.session.deleteMany({ where: { userId } });
  await tx.backupCode.deleteMany({ where: { userId } });
  await tx.apiKey.deleteMany({ where: { userId } });
  await tx.friendship.deleteMany({
    where: { OR: [{ userLowId: userId }, { userHighId: userId }] },
  });
  await tx.block.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
  await tx.favorite.deleteMany({ where: { userId } });
  await tx.notification.deleteMany({ where: { userId } }); // notifications THEY caused stay

  // 4. The row itself. role → USER: a deleted admin must not keep a high rank in the rank rule.
  await tx.user.update({
    where: { id: userId },
    data: {
      deletedAt: new Date(),
      username: `deleted-${randomBytes(6).toString('hex')}`, // 8 + 12 = 20 characters, unique
      email: null,
      passwordHash: null,
      fortyTwoId: null,
      avatarPath: null,
      bio: '',
      banReason: null,
      role: 'USER',
      twoFactorSecret: null,
      twoFactorEnabledAt: null,
      twoFactorLastStep: null,
    },
  });

  // After the commit: files first (a leftover file is only logged), then live connections.
  afterCommit(async () => {
    await deletePublicFile(user.avatarPath);
    await deletePhotoFiles(photos);
    for (const attachment of attachments) {
      await deletePrivateFile(attachment.storagePath);
      await deletePrivateFile(attachment.previewPath);
    }
    closeUserConnections(userId);
  });
  return true;
}
