import type {
  BlockedDto,
  FriendsListDto,
  FriendsOfDto,
  RelationDto,
  RelationStatus,
} from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { onlineAmong, shareStatusBetween } from '../../lib/presence';
import { emitToUser } from '../../lib/socket';
import { transaction, type Tx } from '../../lib/transaction';
import { toSocialUserDto } from './dto';

// Business rules of friends and blocks (design §8). No HTTP here.
// A friendship is ONE row per pair of users, stored sorted (userLowId < userHighId): (A,B) and
// (B,A) can never both exist, and the primary key makes two simultaneous requests safe.

const userSelect = { id: true, username: true, avatarPath: true } as const;
const activeUser = { deletedAt: null, bannedAt: null } as const;

// The sorted pair. UUIDs are lower-case hex, so string order = PostgreSQL's uuid order.
function pairOf(a: string, b: string) {
  return a < b ? { userLowId: a, userHighId: b } : { userLowId: b, userHighId: a };
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// Pushes "refetch your friends" to these users, after the commit.
function friendsChanged(...userIds: string[]) {
  for (const id of userIds) emitToUser(id, 'friends:changed');
}

// ---------- blocks (helper used by chat too) ----------

// Did one of them block the other? Used by friend requests here and by `canSendMessage` in chat (F09).
export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const row = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { blockerId: true },
  });
  return row !== null;
}

// Unknown, deleted and banned users do not exist for social features.
async function requireActiveUser(id: string) {
  const user = await prisma.user.findFirst({ where: { id, ...activeUser }, select: { id: true } });
  if (!user) throw notFound();
}

// ---------- friend requests ----------

// Sends a request. If THEY already asked ME, it simply becomes a friendship.
export async function sendRequest(
  me: string,
  targetId: string,
): Promise<{ status: 'REQUEST_SENT' | 'FRIENDS' }> {
  if (me === targetId) throw badRequest('CANNOT_TARGET_SELF');
  // A blocked user gets exactly the same 404 as an unknown one: blocking stays silent, nobody can
  // find out by trying that someone blocked them.
  await requireActiveUser(targetId);
  if (await isBlockedEitherWay(me, targetId)) throw notFound();

  try {
    return await transaction(async (tx, afterCommit) => {
      const existing = await tx.friendship.findUnique({
        where: { userLowId_userHighId: pairOf(me, targetId) },
      });
      if (existing?.status === 'ACCEPTED') throw conflict('ALREADY_FRIENDS');
      if (existing && existing.requesterId === me) throw conflict('REQUEST_ALREADY_SENT');
      if (existing) {
        await acceptIn(tx, afterCommit, me, targetId);
        return { status: 'FRIENDS' as const };
      }
      await tx.friendship.create({
        data: { ...pairOf(me, targetId), requesterId: me, status: 'PENDING' },
      });
      await notify(tx, afterCommit, {
        userIds: [targetId],
        type: 'FRIEND_REQUEST_RECEIVED',
        data: {},
        actorId: me,
      });
      afterCommit(() => friendsChanged(targetId));
      return { status: 'REQUEST_SENT' as const };
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Both users asked at the same moment and the other transaction won: read again, the answer is
    // now consistent (we become friends, or "already sent").
    return sendRequest(me, targetId);
  }
}

type AfterCommit = (callback: () => void | Promise<void>) => void;

// PENDING → ACCEPTED, only if `requesterId` asked `me`. Conditional update: two clicks, one winner.
async function acceptIn(tx: Tx, afterCommit: AfterCommit, me: string, requesterId: string) {
  const result = await tx.friendship.updateMany({
    where: { ...pairOf(me, requesterId), requesterId, status: 'PENDING' },
    data: { status: 'ACCEPTED', respondedAt: new Date() },
  });
  if (result.count === 0) throw notFound();
  await notify(tx, afterCommit, {
    userIds: [requesterId],
    type: 'FRIEND_REQUEST_ACCEPTED',
    data: {},
    actorId: me,
  });
  afterCommit(() => {
    friendsChanged(me, requesterId);
    shareStatusBetween(me, requesterId);
  });
}

export async function acceptRequest(me: string, requesterId: string) {
  await requireActiveUser(requesterId);
  await transaction((tx, afterCommit) => acceptIn(tx, afterCommit, me, requesterId));
}

// The receiver says no: the row disappears and nobody is told (design exception).
export async function declineRequest(me: string, requesterId: string) {
  const result = await prisma.friendship.deleteMany({
    where: { ...pairOf(me, requesterId), requesterId, status: 'PENDING' },
  });
  if (result.count === 0) throw notFound();
  friendsChanged(me); // my other tabs only
}

// The requester takes the request back.
export async function cancelRequest(me: string, targetId: string) {
  const result = await prisma.friendship.deleteMany({
    where: { ...pairOf(me, targetId), requesterId: me, status: 'PENDING' },
  });
  if (result.count === 0) throw notFound();
  friendsChanged(me, targetId);
}

// ---------- friends ----------

export async function removeFriend(me: string, friendId: string) {
  await transaction(async (tx, afterCommit) => {
    const result = await tx.friendship.deleteMany({
      where: { ...pairOf(me, friendId), status: 'ACCEPTED' },
    });
    if (result.count === 0) throw notFound();
    await notify(tx, afterCommit, {
      userIds: [friendId],
      type: 'FRIEND_REMOVED',
      data: {},
      actorId: me,
    });
    afterCommit(() => friendsChanged(me, friendId));
  });
}

export async function listFriends(me: string): Promise<FriendsListDto> {
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ userLowId: me }, { userHighId: me }] },
    include: {
      userLow: { select: { ...userSelect, deletedAt: true, bannedAt: true } },
      userHigh: { select: { ...userSelect, deletedAt: true, bannedAt: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const entries = rows
    .map((row) => ({ row, other: row.userLowId === me ? row.userHigh : row.userLow }))
    .filter(({ other }) => !other.deletedAt && !other.bannedAt);
  const online = onlineAmong(entries.map(({ other }) => other.id));

  const result: FriendsListDto = { friends: [], incoming: [], outgoing: [] };
  for (const { row, other } of entries) {
    const user = toSocialUserDto(other);
    if (row.status === 'ACCEPTED') {
      result.friends.push({
        user,
        online: online.has(other.id),
        since: (row.respondedAt ?? row.createdAt).toISOString(),
      });
    } else if (row.requesterId === me) {
      result.outgoing.push({ user, createdAt: row.createdAt.toISOString() });
    } else {
      result.incoming.push({ user, createdAt: row.createdAt.toISOString() });
    }
  }
  result.friends.sort((a, b) => a.user.username.localeCompare(b.user.username));
  return result;
}

// What is my relation to this user? (used by the profile page). If THEY blocked me the answer is
// NONE, exactly as if nothing happened: blocking is silent.
export async function getRelation(me: string, otherId: string): Promise<RelationDto> {
  if (me === otherId) return { status: 'SELF' };
  await requireActiveUser(otherId);
  const blocked = await prisma.block.findUnique({
    where: { blockerId_blockedId: { blockerId: me, blockedId: otherId } },
    select: { blockerId: true },
  });
  if (blocked) return { status: 'BLOCKED' };

  const row = await prisma.friendship.findUnique({
    where: { userLowId_userHighId: pairOf(me, otherId) },
  });
  if (!row) return { status: 'NONE' };
  if (row.status === 'ACCEPTED') {
    return { status: 'FRIENDS', online: onlineAmong([otherId]).has(otherId) };
  }
  const status: RelationStatus = row.requesterId === me ? 'REQUEST_SENT' : 'REQUEST_RECEIVED';
  return { status };
}

// The friends of `username`: only that user and their friends may see them; everybody else
// (guests included) gets the same 404 as for an unknown user.
export async function listFriendsOf(viewerId: string, username: string): Promise<FriendsOfDto> {
  const owner = await prisma.user.findFirst({
    where: { username, ...activeUser },
    select: { id: true },
  });
  if (!owner) throw notFound();
  if (owner.id !== viewerId) {
    const link = await prisma.friendship.findFirst({
      where: { ...pairOf(viewerId, owner.id), status: 'ACCEPTED' },
      select: { userLowId: true },
    });
    if (!link) throw notFound();
  }
  const rows = await prisma.friendship.findMany({
    where: { status: 'ACCEPTED', OR: [{ userLowId: owner.id }, { userHighId: owner.id }] },
    include: {
      userLow: { select: { ...userSelect, deletedAt: true, bannedAt: true } },
      userHigh: { select: { ...userSelect, deletedAt: true, bannedAt: true } },
    },
  });
  const friends = rows
    .map((row) => (row.userLowId === owner.id ? row.userHigh : row.userLow))
    .filter((user) => !user.deletedAt && !user.bannedAt)
    .map(toSocialUserDto)
    .sort((a, b) => a.username.localeCompare(b.username));
  return { friends };
}

// ---------- blocks ----------

// Blocking, in ONE transaction: the Block row + the friendship / pending request in both directions
// disappear. Silent: no notification to anybody (design exception). Calling it twice is fine.
export async function blockUser(me: string, targetId: string) {
  if (me === targetId) throw badRequest('CANNOT_TARGET_SELF');
  await requireActiveUser(targetId);
  await transaction(async (tx, afterCommit) => {
    await tx.block.createMany({
      data: [{ blockerId: me, blockedId: targetId }],
      skipDuplicates: true,
    });
    const removed = await tx.friendship.deleteMany({ where: pairOf(me, targetId) });
    // Their friends page drops me / the request, without any notification.
    if (removed.count > 0) afterCommit(() => friendsChanged(me, targetId));
  });
}

// Unblocking does not bring the friendship back.
export async function unblockUser(me: string, targetId: string) {
  await prisma.block.deleteMany({ where: { blockerId: me, blockedId: targetId } });
}

export async function listBlocked(me: string): Promise<BlockedDto> {
  const rows = await prisma.block.findMany({
    where: { blockerId: me, blocked: { deletedAt: null } },
    include: { blocked: { select: userSelect } },
    orderBy: { createdAt: 'desc' },
  });
  return {
    blocks: rows.map((row) => ({
      user: toSocialUserDto(row.blocked),
      since: row.createdAt.toISOString(),
    })),
  };
}
