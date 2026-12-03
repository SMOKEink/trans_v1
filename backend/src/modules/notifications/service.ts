import type { NotificationDto, Page, Pagination } from '@jotia/shared';
import { prisma } from '../../lib/db';
import { notFound } from '../../lib/errors';
import { notificationInclude, toNotificationDtos } from '../../lib/notify';

// Business rules of the notification center. Creating notifications is NOT here: it is the one
// function notify() in lib/notify.ts, called by the module that does the action.
// Everything here is scoped to the logged-in user: someone else's id gives the same 404.

export async function listNotifications(
  userId: string,
  { page, pageSize }: Pagination,
): Promise<Page<NotificationDto>> {
  const [rows, total] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      include: notificationInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.notification.count({ where: { userId } }),
  ]);
  return { items: await toNotificationDtos(rows), page, pageSize, total };
}

export function unreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(userId: string, id: string) {
  // The owner is part of the filter: someone else's id changes nothing.
  const result = await prisma.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count > 0) return;
  // 0 rows: already read (fine, idempotent) or not yours / unknown (404).
  const own = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
  if (!own) throw notFound();
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function deleteNotification(userId: string, id: string) {
  const result = await prisma.notification.deleteMany({ where: { id, userId } });
  if (result.count === 0) throw notFound();
}
