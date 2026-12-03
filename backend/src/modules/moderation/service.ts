import type { Page, ReportDto, ReportsQuery, Role } from '@jotia/shared';
import type { Prisma } from '../../generated/prisma/client';
import { audit } from '../../lib/audit';
import { prisma } from '../../lib/db';
import { AppError, notFound } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { transaction, type Tx } from '../../lib/transaction';
import { removeListingAsModerator } from '../listings/service';
import { toReportDto } from './dto';

// The moderation queue (MODERATOR and above). No HTTP here. Business rules:
// - a report is handled ONCE: the update is conditional ("where status is still OPEN"), so with two
//   moderators at the same time one wins and the other gets 409 REPORT_ALREADY_HANDLED;
// - the reporter is told THAT it was handled, never how (REPORT_HANDLED has no details);
// - every action is in the audit log, in the same transaction.

type Actor = { id: string; role: Role };
type AfterCommit = (callback: () => void | Promise<void>) => void;

const named = { select: { id: true, username: true, deletedAt: true } };
const reportInclude = {
  reporter: named,
  handledBy: named,
  listing: {
    select: {
      id: true,
      title: true,
      status: true,
      seller: { select: { id: true, username: true, deletedAt: true, role: true } },
      photos: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 1,
        select: { thumbPath: true },
      },
    },
  },
  targetUser: {
    select: { id: true, username: true, deletedAt: true, role: true, bannedAt: true },
  },
} satisfies Prisma.ReportInclude;

export async function listReports(actor: Actor, query: ReportsQuery): Promise<Page<ReportDto>> {
  const where: Prisma.ReportWhereInput = { status: query.status };
  if (query.targetType === 'listing') where.listingId = { not: null };
  if (query.targetType === 'user') where.targetUserId = { not: null };
  // The queue: oldest OPEN first (nobody waits forever); handled ones: newest first.
  const order: Prisma.ReportOrderByWithRelationInput[] =
    query.status === 'OPEN'
      ? [{ createdAt: 'asc' }, { id: 'asc' }]
      : [{ handledAt: 'desc' }, { id: 'desc' }];

  const [rows, total] = await Promise.all([
    prisma.report.findMany({
      where,
      include: reportInclude,
      orderBy: order,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.report.count({ where }),
  ]);

  // "N other open reports on this": two grouped counts for the whole page (no N+1).
  const listingIds = rows.flatMap((r) => (r.listingId ? [r.listingId] : []));
  const userIds = rows.flatMap((r) => (r.targetUserId ? [r.targetUserId] : []));
  const [byListing, byUser] = await Promise.all([
    prisma.report.groupBy({
      by: ['listingId'],
      where: { status: 'OPEN', listingId: { in: listingIds } },
      _count: { _all: true },
    }),
    prisma.report.groupBy({
      by: ['targetUserId'],
      where: { status: 'OPEN', targetUserId: { in: userIds } },
      _count: { _all: true },
    }),
  ]);
  const openOn = new Map<string, number>([
    ...byListing.map((g) => [g.listingId!, g._count._all] as const),
    ...byUser.map((g) => [g.targetUserId!, g._count._all] as const),
  ]);
  const items = rows.map((row) => {
    const open = openOn.get(row.listingId ?? row.targetUserId ?? '') ?? 0;
    return toReportDto(row, actor.role, Math.max(0, open - (row.status === 'OPEN' ? 1 : 0)));
  });
  return { items, page: query.page, pageSize: query.pageSize, total };
}

// Marks ONE report handled (conditional update), writes the audit line, tells the reporter.
// Runs inside a transaction.
async function closeReport(
  tx: Tx,
  afterCommit: AfterCommit,
  actor: Actor,
  id: string,
  status: 'RESOLVED' | 'DISMISSED',
  note: string | undefined,
  extraDetails: Prisma.InputJsonObject = {},
): Promise<void> {
  const { count } = await tx.report.updateMany({
    where: { id, status: 'OPEN' },
    data: { status, handledById: actor.id, handledAt: new Date(), resolutionNote: note || null },
  });
  if (count === 0) {
    const exists = await tx.report.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw notFound();
    throw new AppError(409, 'REPORT_ALREADY_HANDLED', 'Already handled');
  }
  const report = await tx.report.findUniqueOrThrow({
    where: { id },
    select: { reporterId: true, listingId: true, targetUserId: true },
  });
  await audit(tx, {
    actorId: actor.id,
    action: status === 'RESOLVED' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED',
    targetUserId: report.targetUserId ?? undefined,
    targetListingId: report.listingId ?? undefined,
    details: { reportId: id, ...(note ? { note } : {}), ...extraDetails },
  });
  await notify(tx, afterCommit, {
    userIds: [report.reporterId],
    type: 'REPORT_HANDLED',
    data: { reportId: id },
    actorId: actor.id,
  });
}

export async function handleReport(
  actor: Actor,
  id: string,
  status: 'RESOLVED' | 'DISMISSED',
  note?: string,
): Promise<void> {
  await transaction((tx, afterCommit) => closeReport(tx, afterCommit, actor, id, status, note));
}

// Removes a listing (any state) with a reason. With `reportId`, every OPEN report on this listing is
// resolved in the same transaction and its reporter is told (one removal answers them all).
export async function removeListing(
  actor: Actor,
  listingId: string,
  reason: string,
  reportId?: string,
): Promise<void> {
  if (reportId) {
    const report = await prisma.report.findFirst({ where: { id: reportId, listingId } });
    if (!report) throw notFound();
  }
  await removeListingAsModerator({
    listingId,
    actor,
    reason,
    inTransaction: reportId
      ? async (tx, afterCommit) => {
          const open = await tx.report.findMany({
            where: { listingId, status: 'OPEN' },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          });
          for (const report of open) {
            await closeReport(tx, afterCommit, actor, report.id, 'RESOLVED', undefined, {
              via: 'LISTING_REMOVED',
            });
          }
        }
      : undefined,
  });
}
