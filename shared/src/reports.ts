import { z } from './zod';
import { uuidSchema } from './common';
import { REPORT_REASONS, type ListingStatus, type ReportReason, type Role } from './lists';
import { paginationSchema } from './pagination';

// Reports and moderation (design 01 "Roles & permissions", design 02 §5 Report).

export const REPORT_COMMENT_MAX = 500;
export const REPORT_STATUSES = ['OPEN', 'RESOLVED', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

// POST /api/reports — EXACTLY ONE target (the database has the same rule as a CHECK).
// The comment is optional, except for OTHER ("other" alone tells the moderators nothing).
export const createReportSchema = z
  .strictObject({
    listingId: uuidSchema.optional(),
    targetUserId: uuidSchema.optional(),
    reason: z.enum(REPORT_REASONS),
    comment: z.string().trim().max(REPORT_COMMENT_MAX).optional(),
  })
  .refine((value) => (value.listingId === undefined) !== (value.targetUserId === undefined), {
    message: 'EXACTLY_ONE_TARGET',
    path: ['listingId'],
  })
  .refine((value) => value.reason !== 'OTHER' || (value.comment ?? '') !== '', {
    message: 'REQUIRED',
    path: ['comment'],
  });
export type CreateReportInput = z.infer<typeof createReportSchema>;

// GET /api/mod/reports
export const reportsQuerySchema = paginationSchema.extend({
  status: z.enum(REPORT_STATUSES).default('OPEN'),
  targetType: z.enum(['listing', 'user']).optional(),
});
export type ReportsQuery = z.infer<typeof reportsQuerySchema>;

// POST /api/mod/reports/:id/dismiss and /resolve
export const handleReportSchema = z.strictObject({
  note: z.string().trim().max(REPORT_COMMENT_MAX).optional(),
});
export type HandleReportInput = z.infer<typeof handleReportSchema>;

// POST /api/mod/listings/:id/remove — `reportId`: also resolve the open reports on this listing.
export const moderatorRemoveSchema = z.strictObject({
  reason: z.string().trim().min(1, 'REQUIRED').max(REPORT_COMMENT_MAX),
  reportId: uuidSchema.optional(),
});
export type ModeratorRemoveInput = z.infer<typeof moderatorRemoveSchema>;

// ---------- what the moderation API returns ----------

export type ReportTargetDto =
  | {
      type: 'listing';
      listing: {
        id: string;
        title: string;
        status: ListingStatus;
        sellerId: string;
        sellerUsername: string | null; // null = deleted user
        thumbUrl: string | null;
      };
    }
  | {
      type: 'user';
      user: {
        id: string;
        username: string | null; // null = deleted user
        role: Role;
        bannedAt: string | null;
        deleted: boolean;
      };
    };

export interface ReportDto {
  id: string;
  reason: ReportReason;
  comment: string | null; // user content, shown as written
  status: ReportStatus;
  createdAt: string;
  reporter: { id: string; username: string | null }; // null = deleted user
  target: ReportTargetDto;
  otherOpenReports: number; // other OPEN reports on the same target
  handledBy: { id: string; username: string | null } | null;
  handledAt: string | null;
  resolutionNote: string | null;
  // What THIS moderator may do (rank rule computed on the server).
  flags: { canRemoveListing: boolean; canBanUser: boolean };
}
