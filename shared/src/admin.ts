import { z } from './zod';
import { uuidSchema } from './common';
import { ROLES, type Role } from './lists';
import { paginationSchema } from './pagination';
import { BIO_MAX, usernameSchema } from './rules';

// Staff API (design 01 "Roles & permissions"). Strict schemas: unknown fields are refused.

export const USER_STATUSES = ['active', 'banned', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

// GET /api/admin/users
export const adminUsersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(50).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

// POST /api/admin/users/:id/ban — a reason is always required.
export const banUserSchema = z.strictObject({
  reason: z.string().trim().min(1, 'REQUIRED').max(500),
});
export type BanUserInput = z.infer<typeof banUserSchema>;

// PATCH /api/admin/users/:id — staff may edit username, bio, remove the avatar. Never email,
// password or 2FA.
export const adminEditUserSchema = z
  .strictObject({
    username: usernameSchema.optional(),
    bio: z.string().trim().max(BIO_MAX).optional(),
    removeAvatar: z.literal(true).optional(),
  })
  .refine(
    (value) =>
      value.username !== undefined || value.bio !== undefined || value.removeAvatar !== undefined,
    { message: 'AT_LEAST_ONE_FIELD' },
  );
export type AdminEditUserInput = z.infer<typeof adminEditUserSchema>;

// POST /api/admin/users/:id/role
export const changeRoleSchema = z.strictObject({ role: z.enum(ROLES) });
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;

// GET /api/admin/audit
export const auditQuerySchema = paginationSchema.extend({
  action: z.string().trim().min(1).max(50).optional(),
  actorId: uuidSchema.optional(),
  targetUserId: uuidSchema.optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

// DELETE /api/account — re-confirmation (design A3): email accounts send their password; 42 accounts
// type their username (+ a 2FA code when 2FA is on). The service decides which one is needed.
export const deleteAccountSchema = z.strictObject({
  password: z.string().max(200).optional(),
  confirmUsername: z.string().trim().max(50).optional(),
  twoFactorCode: z.string().trim().max(20).optional(),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

// ---------- what the staff API returns ----------

export interface AdminUserRowDto {
  id: string;
  username: string;
  email: string | null; // admins and above only
  role: Role;
  createdAt: string;
  bannedAt: string | null;
  deletedAt: string | null;
  listingsCount: number;
}

// What the viewer may do to this user (computed with the rank rule; the UI shows only these).
export interface AdminUserFlagsDto {
  canEdit: boolean;
  canBan: boolean;
  canUnban: boolean;
  canChangeRole: boolean;
  canDelete: boolean;
  allowedRoles: Role[];
}

export interface AuditEntryDto {
  id: string;
  action: string;
  actor: { id: string; username: string | null }; // null username = deleted user
  target: { id: string; username: string | null } | null;
  targetListingId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminUserDetailDto extends AdminUserRowDto {
  bio: string;
  avatarUrl: string | null;
  authProvider: 'EMAIL' | 'FORTY_TWO';
  twoFactorEnabled: boolean;
  banReason: string | null;
  listingCounts: { AVAILABLE: number; RESERVED: number; SOLD: number; REMOVED: number };
  reportsAgainst: number;
  recentAudit: AuditEntryDto[];
  flags: AdminUserFlagsDto;
}
