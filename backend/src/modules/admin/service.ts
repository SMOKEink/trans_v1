import type {
  AdminEditUserInput,
  AdminUserDetailDto,
  AdminUserRowDto,
  AdminUsersQuery,
  AuditEntryDto,
  AuditQuery,
  Page,
  Role,
} from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import { anonymizeUser } from '../../lib/anonymize';
import { audit } from '../../lib/audit';
import { prisma } from '../../lib/db';
import { AppError, conflict, forbidden, notFound } from '../../lib/errors';
import { deletePublicFile } from '../../lib/files';
import { notify } from '../../lib/notify';
import { canActOn, canGrantRole } from '../../lib/rank';
import { closeUserConnections } from '../../lib/socket';
import { transaction, type Tx } from '../../lib/transaction';
import { publicFileUrl } from '../../lib/urls';
import { computeFlags, rolesBelow, toAdminUserRowDto, toAuditEntryDto } from './dto';

// Business rules of the staff API (design 01 "Roles & permissions"). No HTTP here.
//
// THE rule (lib/rank.ts): you can only act on people strictly below you. We enforce it INSIDE the
// conditional update ("... where role is one of the roles below mine"), so a role change happening at
// the same moment cannot slip through between a check and a write. If the update touches 0 rows we
// look again to answer the right code: 404 (unknown / deleted), 403 (rank too low) or 409 (state).

type Actor = { id: string; role: Role };

const usernameTaken = () =>
  new AppError(409, 'USERNAME_TAKEN', 'Already used', { username: 'USERNAME_TAKEN' });

// 0 rows were updated: why?
async function explainFailure(tx: Tx, actor: Actor, id: string, otherwise: () => AppError) {
  const row = await tx.user.findUnique({ where: { id }, select: { role: true, deletedAt: true } });
  if (!row || row.deletedAt) return notFound();
  if (!canActOn(actor.role, row.role)) return forbidden();
  return otherwise();
}

// The extra condition of every staff update: the target is alive and strictly below the actor.
const aliveBelow = (actor: Actor) =>
  ({ deletedAt: null, role: { in: rolesBelow(actor.role) } }) satisfies Prisma.UserWhereInput;

// ---------- lists ----------

const rowSelect = {
  id: true,
  username: true,
  email: true,
  role: true,
  createdAt: true,
  bannedAt: true,
  deletedAt: true,
  _count: { select: { listings: true } },
} satisfies Prisma.UserSelect;

export async function listUsers(
  actor: Actor,
  query: AdminUsersQuery,
): Promise<Page<AdminUserRowDto>> {
  const where: Prisma.UserWhereInput = {};
  // Prisma passes startsWith to LIKE as is: % and _ would be wildcards, so we escape them (and \).
  if (query.q) {
    where.username = { startsWith: query.q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
  }
  if (query.role) where.role = query.role;
  if (query.status === 'active') Object.assign(where, { bannedAt: null, deletedAt: null });
  if (query.status === 'banned') Object.assign(where, { bannedAt: { not: null }, deletedAt: null });
  if (query.status === 'deleted') where.deletedAt = { not: null };

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: rowSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  return {
    items: rows.map((row) => toAdminUserRowDto(row, actor.role)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

const auditInclude = {
  actor: { select: { id: true, username: true, deletedAt: true } },
  targetUser: { select: { id: true, username: true, deletedAt: true } },
} satisfies Prisma.AuditLogInclude;

export async function getUserDetail(actor: Actor, id: string): Promise<AdminUserDetailDto> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...rowSelect,
      bio: true,
      avatarPath: true,
      authProvider: true,
      twoFactorEnabledAt: true,
      banReason: true,
    },
  });
  if (!user) throw notFound();
  const [byStatus, reportsAgainst, recent] = await Promise.all([
    prisma.listing.groupBy({ by: ['status'], where: { sellerId: id }, _count: { _all: true } }),
    prisma.report.count({ where: { targetUserId: id } }),
    prisma.auditLog.findMany({
      where: { targetUserId: id },
      include: auditInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
    }),
  ]);
  const listingCounts = { AVAILABLE: 0, RESERVED: 0, SOLD: 0, REMOVED: 0 };
  for (const group of byStatus) listingCounts[group.status] = group._count._all;
  return {
    ...toAdminUserRowDto(user, actor.role),
    bio: user.bio,
    avatarUrl: publicFileUrl(user.avatarPath),
    authProvider: user.authProvider,
    twoFactorEnabled: user.twoFactorEnabledAt !== null,
    banReason: user.banReason,
    listingCounts,
    reportsAgainst,
    recentAudit: recent.map(toAuditEntryDto),
    flags: computeFlags(actor.role, user),
  };
}

// ---------- ban / unban ----------

export async function banUser(actor: Actor, id: string, reason: string): Promise<void> {
  await transaction(async (tx, afterCommit) => {
    // Conditional update: only if alive, not banned yet, and strictly below the actor.
    const { count } = await tx.user.updateMany({
      where: { id, bannedAt: null, ...aliveBelow(actor) },
      data: { bannedAt: new Date(), banReason: reason },
    });
    if (count === 0) {
      throw await explainFailure(
        tx,
        actor,
        id,
        () => new AppError(409, 'ALREADY_BANNED', 'Already banned'),
      );
    }
    await tx.session.deleteMany({ where: { userId: id } }); // logged out everywhere, at once
    await audit(tx, {
      actorId: actor.id,
      action: 'USER_BANNED',
      targetUserId: id,
      details: { reason },
    });
    afterCommit(() => closeUserConnections(id)); // open tabs close; presence follows by itself
  });
}

export async function unbanUser(actor: Actor, id: string): Promise<void> {
  await transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id }, select: { banReason: true } });
    const { count } = await tx.user.updateMany({
      where: { id, bannedAt: { not: null }, ...aliveBelow(actor) },
      data: { bannedAt: null, banReason: null },
    });
    if (count === 0) {
      throw await explainFailure(
        tx,
        actor,
        id,
        () => new AppError(409, 'NOT_BANNED', 'Not banned'),
      );
    }
    await audit(tx, {
      actorId: actor.id,
      action: 'USER_UNBANNED',
      targetUserId: id,
      details: { previousReason: before?.banReason ?? null },
    });
  });
}

// ---------- edit ----------

export async function editUser(actor: Actor, id: string, input: AdminEditUserInput): Promise<void> {
  let oldAvatar: string | null = null;
  try {
    await transaction(async (tx, afterCommit) => {
      const before = await tx.user.findFirst({
        where: { id, ...aliveBelow(actor) },
        select: { username: true, bio: true, avatarPath: true },
      });
      if (!before) throw await explainFailure(tx, actor, id, notFound);

      const changed: string[] = [];
      const data: Prisma.UserUpdateManyMutationInput = {};
      if (input.username !== undefined && input.username !== before.username) {
        data.username = input.username;
        changed.push('username');
      }
      if (input.bio !== undefined && input.bio !== before.bio) {
        data.bio = input.bio;
        changed.push('bio');
      }
      if (input.removeAvatar && before.avatarPath) {
        data.avatarPath = null;
        changed.push('avatar');
      }
      if (changed.length === 0) return; // nothing to change: nothing to notify or log

      const { count } = await tx.user.updateMany({ where: { id, ...aliveBelow(actor) }, data });
      if (count === 0) throw await explainFailure(tx, actor, id, conflict);
      await notify(tx, afterCommit, {
        userIds: [id],
        type: 'PROFILE_EDITED_BY_STAFF',
        data: { fields: changed },
        actorId: actor.id,
      });
      await audit(tx, {
        actorId: actor.id,
        action: 'USER_EDITED',
        targetUserId: id,
        details: {
          fields: changed,
          ...(data.username ? { oldUsername: before.username, newUsername: input.username } : {}),
        },
      });
      if (changed.includes('avatar')) oldAvatar = before.avatarPath;
    });
  } catch (error) {
    // The unique constraint is the real guard when the name is taken (also by a concurrent edit).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw usernameTaken();
    }
    throw error;
  }
  await deletePublicFile(oldAvatar); // row first, file after the commit
}

// ---------- role ----------

export async function changeRole(actor: Actor, id: string, role: Role): Promise<void> {
  const target = await prisma.user.findUnique({
    where: { id },
    select: { role: true, deletedAt: true },
  });
  if (!target || target.deletedAt) throw notFound();
  // Both halves of the rule, BEFORE any write: act on people below me, give roles below mine.
  if (!canActOn(actor.role, target.role) || !canGrantRole(actor.role, role)) throw forbidden();
  if (target.role === role) throw new AppError(409, 'ROLE_UNCHANGED', 'Same role');

  await transaction(async (tx, afterCommit) => {
    // Only if the role is still the one we checked (a concurrent change → 409, never a wrong rank).
    const { count } = await tx.user.updateMany({
      where: { id, deletedAt: null, role: target.role },
      data: { role },
    });
    if (count === 0) throw await explainFailure(tx, actor, id, conflict);
    await notify(tx, afterCommit, {
      userIds: [id],
      type: 'ROLE_CHANGED',
      data: { role },
      actorId: actor.id,
    });
    await audit(tx, {
      actorId: actor.id,
      action: 'ROLE_CHANGED',
      targetUserId: id,
      details: { oldRole: target.role, newRole: role },
    });
    // No session change needed: sessions read the role from the database at every request.
  });
}

// ---------- delete (anonymize) ----------

export async function deleteUser(actor: Actor, id: string): Promise<void> {
  await transaction(async (tx, afterCommit) => {
    const before = await tx.user.findUnique({ where: { id }, select: { role: true } });
    const done = await anonymizeUser(tx, afterCommit, id, {
      role: { in: rolesBelow(actor.role) },
    });
    if (!done) throw await explainFailure(tx, actor, id, notFound);
    // Details never hold the old username or email: the point of deleting is to forget them.
    await audit(tx, {
      actorId: actor.id,
      action: 'USER_DELETED',
      targetUserId: id,
      details: { role: before?.role ?? 'USER' },
    });
  });
}

// ---------- audit log ----------

export async function listAudit(query: AuditQuery): Promise<Page<AuditEntryDto>> {
  const where: Prisma.AuditLogWhereInput = {
    action: query.action,
    actorId: query.actorId,
    targetUserId: query.targetUserId,
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return {
    items: rows.map(toAuditEntryDto),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}
