import { ROLES, type AuditEntryDto, type AdminUserRowDto, type Role } from '@jotia/shared';
import { roleRank } from '../../middleware/auth';
import { canActOn } from '../../lib/rank';

// Mapping functions: database rows → what the staff API sends (never raw rows).

export function toAdminUserRowDto(
  user: {
    id: string;
    username: string;
    email: string | null;
    role: Role;
    createdAt: Date;
    bannedAt: Date | null;
    deletedAt: Date | null;
    _count: { listings: number };
  },
  viewerRole: Role,
): AdminUserRowDto {
  return {
    id: user.id,
    username: user.username,
    // Moderators need usernames to ban people, not email addresses (data minimisation).
    email: roleRank(viewerRole) >= roleRank('ADMIN') ? user.email : null,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    bannedAt: user.bannedAt?.toISOString() ?? null,
    deletedAt: user.deletedAt?.toISOString() ?? null,
    listingsCount: user._count.listings,
  };
}

// What the VIEWER may do to this user: the rank rule, computed once on the server.
export function computeFlags(
  viewerRole: Role,
  target: { role: Role; bannedAt: Date | null; deletedAt: Date | null },
) {
  const isAdmin = roleRank(viewerRole) >= roleRank('ADMIN');
  const below = canActOn(viewerRole, target.role) && target.deletedAt === null;
  const allowedRoles =
    isAdmin && below ? rolesBelow(viewerRole).filter((r) => r !== target.role) : [];
  return {
    canEdit: isAdmin && below,
    canBan: below && target.bannedAt === null,
    canUnban: below && target.bannedAt !== null,
    canChangeRole: allowedRoles.length > 0,
    canDelete: isAdmin && below,
    allowedRoles,
  };
}

// Roles strictly below a role (the roles it may give).
export const rolesBelow = (role: Role): Role[] => ROLES.filter((r) => roleRank(r) < roleRank(role));

type NamedUser = { id: string; username: string; deletedAt: Date | null };
const named = (user: NamedUser) => ({
  id: user.id,
  username: user.deletedAt ? null : user.username, // a deleted user has no name
});

export function toAuditEntryDto(row: {
  id: string;
  action: string;
  actor: NamedUser;
  targetUser: NamedUser | null;
  targetListingId: string | null;
  details: unknown;
  createdAt: Date;
}): AuditEntryDto {
  return {
    id: row.id,
    action: row.action,
    actor: named(row.actor),
    target: row.targetUser ? named(row.targetUser) : null,
    targetListingId: row.targetListingId,
    details: (row.details ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  };
}
