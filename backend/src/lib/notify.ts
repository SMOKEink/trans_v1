import {
  type NotificationData,
  type NotificationDto,
  type NotificationType,
  notificationDataSchemas,
} from '@jotia/shared';
import { prisma } from './db';
import type { Tx } from './transaction';
import { emitToUser } from './socket';
import { publicFileUrl } from './urls';
import { unreadCounts } from '../modules/chat/unread';

type AfterCommit = (callback: () => void | Promise<void>) => void;

interface NotifyInput<T extends NotificationType> {
  userIds: string[];
  type: T;
  data: NotificationData<T>;
  actorId?: string | null; // who caused it (never notified about their own action)
  groupKey?: string; // "conversation:<id>" / "listing:<id>": one notification per group, updated
}

// Saves notifications IN the caller's transaction (same commit as the action), then pushes them
// live AFTER the commit (afterCommit). Stored as type + data + actor, never as text.
// - without groupKey: one bulk insert
// - with groupKey: upsert per user on (userId, groupKey) → back to unread, updatedAt bumped
export async function notify<T extends NotificationType>(
  tx: Tx,
  afterCommit: AfterCommit,
  input: NotifyInput<T>,
): Promise<void> {
  const data = notificationDataSchemas[input.type].parse(input.data) as object;
  const actorId = input.actorId ?? null;
  const userIds = [...new Set(input.userIds)].filter((id) => id !== actorId);
  if (userIds.length === 0) return;

  let ids: string[];
  if (!input.groupKey) {
    const rows = await tx.notification.createManyAndReturn({
      data: userIds.map((userId) => ({ userId, actorId, type: input.type, data })),
      select: { id: true },
    });
    ids = rows.map((row) => row.id);
  } else {
    ids = [];
    for (const userId of userIds) {
      const row = await tx.notification.upsert({
        where: { userId_groupKey: { userId, groupKey: input.groupKey } },
        create: { userId, actorId, type: input.type, data, groupKey: input.groupKey },
        update: { actorId, type: input.type, data, readAt: null, updatedAt: new Date() },
        select: { id: true },
      });
      ids.push(row.id);
    }
  }

  afterCommit(() => pushNotifications(ids));
}

export const notificationInclude = {
  actor: { select: { id: true, username: true, avatarPath: true, deletedAt: true } },
} as const;

type NotificationRow = Parameters<typeof toNotificationDto>[0] & { userId: string };

// Adds `count` to NEW_MESSAGES: the conversation's CURRENT unread count for the recipient.
// One query per recipient for the whole batch (no N+1 when listing).
export async function toNotificationDtos(rows: NotificationRow[]): Promise<NotificationDto[]> {
  const conversationOf = (row: NotificationRow) =>
    row.type === 'NEW_MESSAGES'
      ? (row.data as { conversationId?: string } | null)?.conversationId
      : undefined;
  const wanted = new Map<string, Set<string>>(); // userId → conversation ids
  for (const row of rows) {
    const conversationId = conversationOf(row);
    if (!conversationId) continue;
    const set = wanted.get(row.userId) ?? new Set<string>();
    set.add(conversationId);
    wanted.set(row.userId, set);
  }
  const counts = new Map<string, number>(); // "userId:conversationId" → unread
  for (const [userId, ids] of wanted) {
    const unread = await unreadCounts(userId, [...ids]);
    for (const id of ids) counts.set(`${userId}:${id}`, unread.get(id) ?? 0);
  }
  return rows.map((row) => {
    const conversationId = conversationOf(row);
    return toNotificationDto(
      row,
      conversationId ? counts.get(`${row.userId}:${conversationId}`) : undefined,
    );
  });
}

export async function pushNotifications(ids: string[]) {
  const rows = await prisma.notification.findMany({
    where: { id: { in: ids } },
    include: notificationInclude,
  });
  const dtos = await toNotificationDtos(rows);
  rows.forEach((row, index) => emitToUser(row.userId, 'notification:new', dtos[index]!));
}

// Mapping function: database row → what the API sends (never the raw row).
export function toNotificationDto(
  row: {
    id: string;
    type: string;
    data: unknown;
    readAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    actor: {
      id: string;
      username: string;
      avatarPath: string | null;
      deletedAt: Date | null;
    } | null;
  },
  count?: number,
): NotificationDto {
  return {
    id: row.id,
    type: row.type as NotificationType,
    data: (row.data ?? {}) as Record<string, unknown>,
    actor: row.actor
      ? {
          id: row.actor.id,
          username: row.actor.deletedAt ? '' : row.actor.username, // a deleted user has no name
          avatarUrl: row.actor.deletedAt ? null : publicFileUrl(row.actor.avatarPath),
          deleted: row.actor.deletedAt !== null,
        }
      : null,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(count !== undefined ? { count } : {}),
  };
}
