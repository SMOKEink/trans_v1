import type { CreateReportInput } from '@jotia/shared';
import { AppError, notFound } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { transaction } from '../../lib/transaction';
import { visibleListings } from '../listings/visible';

// Creating a report (any logged-in user). No HTTP here.
// Rules: the target must exist and be visible to the reporter (a removed / hidden listing is 404),
// you cannot report yourself or your own listing, and you can have only ONE open report per target.
// The duplicate check is "look, then insert": two requests in the same millisecond could both pass
// (design 02 §9 accepts this; the moderators simply see two reports). No unique index, no migration.

export async function createReport(
  reporterId: string,
  input: CreateReportInput,
): Promise<{ id: string }> {
  return transaction(async (tx, afterCommit) => {
    if (input.listingId) {
      const listing = await tx.listing.findFirst({
        where: { id: input.listingId, OR: [visibleListings, { sellerId: reporterId }] },
        select: { sellerId: true },
      });
      if (!listing) throw notFound();
      if (listing.sellerId === reporterId) {
        throw new AppError(400, 'CANNOT_REPORT_OWN', 'Cannot report your own listing');
      }
    } else {
      if (input.targetUserId === reporterId) {
        throw new AppError(400, 'CANNOT_REPORT_OWN', 'Cannot report yourself');
      }
      const user = await tx.user.findFirst({
        where: { id: input.targetUserId, deletedAt: null },
        select: { id: true },
      });
      if (!user) throw notFound();
    }

    const duplicate = await tx.report.findFirst({
      where: {
        reporterId,
        status: 'OPEN',
        listingId: input.listingId ?? null,
        targetUserId: input.targetUserId ?? null,
      },
      select: { id: true },
    });
    if (duplicate) throw new AppError(409, 'ALREADY_REPORTED', 'Already reported');

    const report = await tx.report.create({
      data: {
        reporterId,
        listingId: input.listingId,
        targetUserId: input.targetUserId,
        reason: input.reason,
        comment: input.comment || null,
      },
      select: { id: true },
    });

    // Every active moderator, admin and super admin (never the reporter: notify() removes them).
    const staff = await tx.user.findMany({
      where: { role: { not: 'USER' }, deletedAt: null, bannedAt: null },
      select: { id: true },
    });
    await notify(tx, afterCommit, {
      userIds: staff.map((user) => user.id),
      type: 'REPORT_CREATED',
      data: { reportId: report.id },
      actorId: reporterId,
    });
    return report;
  });
}
