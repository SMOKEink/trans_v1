import type { ListingStatus, ReportDto, Role } from '@jotia/shared';
import { canActOn } from '../../lib/rank';
import { publicFileUrl } from '../../lib/urls';

// Mapping function: report row → what the moderation queue sends (never the raw row).
type Named = { id: string; username: string; deletedAt: Date | null };
const named = (user: Named) => ({ id: user.id, username: user.deletedAt ? null : user.username });

export interface ReportRow {
  id: string;
  reason: ReportDto['reason'];
  comment: string | null;
  status: ReportDto['status'];
  createdAt: Date;
  handledAt: Date | null;
  resolutionNote: string | null;
  reporter: Named;
  handledBy: Named | null;
  listing: {
    id: string;
    title: string;
    status: ListingStatus;
    seller: Named & { role: Role };
    photos: { thumbPath: string }[];
  } | null;
  targetUser: (Named & { role: Role; bannedAt: Date | null }) | null;
}

export function toReportDto(row: ReportRow, viewerRole: Role, otherOpenReports: number): ReportDto {
  const { listing, targetUser } = row;
  return {
    id: row.id,
    reason: row.reason,
    comment: row.comment,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    reporter: named(row.reporter),
    target: listing
      ? {
          type: 'listing',
          listing: {
            id: listing.id,
            title: listing.title,
            status: listing.status,
            sellerId: listing.seller.id,
            sellerUsername: named(listing.seller).username,
            thumbUrl: publicFileUrl(listing.photos[0]?.thumbPath),
          },
        }
      : {
          type: 'user',
          user: {
            id: targetUser!.id,
            username: named(targetUser!).username,
            role: targetUser!.role,
            bannedAt: targetUser!.bannedAt?.toISOString() ?? null,
            deleted: targetUser!.deletedAt !== null,
          },
        },
    otherOpenReports,
    handledBy: row.handledBy ? named(row.handledBy) : null,
    handledAt: row.handledAt?.toISOString() ?? null,
    resolutionNote: row.resolutionNote,
    flags: {
      canRemoveListing:
        listing !== null &&
        listing.status !== 'REMOVED' &&
        canActOn(viewerRole, listing.seller.role),
      canBanUser:
        targetUser !== null &&
        targetUser.deletedAt === null &&
        targetUser.bannedAt === null &&
        canActOn(viewerRole, targetUser.role),
    },
  };
}
