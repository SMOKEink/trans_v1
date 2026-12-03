import type { QueryClient } from '@tanstack/react-query';
import type { NotificationDto, Page } from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';

// Calls to /api/notifications/* (one small function per route), the query keys, and the function
// that applies a live notification to the cache. Every key starts with "notifications".

export const NOTIFICATIONS_ROOT = ['notifications'] as const;
export const countKey = ['notifications', 'count'] as const;
export const listKey = (page: number, pageSize: number) =>
  ['notifications', 'list', page, pageSize] as const;

export const PAGE_SIZE = 20; // the /notifications page
export const PANEL_SIZE = 8; // the bell's small panel

export const fetchNotifications = (page: number, pageSize: number) =>
  api<Page<NotificationDto>>(`/notifications${toQueryString({ page, pageSize })}`);
export const fetchNotificationCount = () => api<{ count: number }>('/notifications/unread-count');
export const markNotificationRead = (id: string) =>
  api<void>(`/notifications/${id}/read`, { method: 'POST' });
export const markAllNotificationsRead = () =>
  api<void>('/notifications/read-all', { method: 'POST' });
export const deleteNotification = (id: string) =>
  api<void>(`/notifications/${id}`, { method: 'DELETE' });

// A notification arrived by socket. A GROUPED notification arrives again with the SAME id (the
// server updated the row): it must move to the top, never appear twice, and count only once.
export function applyIncoming(queryClient: QueryClient, incoming: NotificationDto) {
  let known: NotificationDto | undefined;
  queryClient.setQueriesData<Page<NotificationDto>>(
    { queryKey: ['notifications', 'list'] },
    (page) => {
      if (!page) return page;
      const existing = page.items.find((item) => item.id === incoming.id);
      known ??= existing;
      const others = page.items.filter((item) => item.id !== incoming.id);
      if (page.page !== 1) return { ...page, items: others }; // it moved to page 1
      return {
        ...page,
        items: [incoming, ...others].slice(0, page.pageSize),
        total: existing ? page.total : page.total + 1,
      };
    },
  );
  if (known) {
    // Counted before: it only changes the counter if it had been read in the meantime.
    if (known.readAt !== null && incoming.readAt === null) {
      queryClient.setQueryData<{ count: number }>(countKey, (old) =>
        old ? { count: old.count + 1 } : old,
      );
    }
  } else {
    // Not in any cached list: we cannot know if the counter already included it → ask the server.
    void queryClient.invalidateQueries({ queryKey: countKey });
  }
}

// "Mark all as read" shown immediately (the server call follows).
export function applyAllRead(queryClient: QueryClient) {
  const now = new Date().toISOString();
  queryClient.setQueryData<{ count: number }>(countKey, { count: 0 });
  queryClient.setQueriesData<Page<NotificationDto>>(
    { queryKey: ['notifications', 'list'] },
    (page) =>
      page
        ? { ...page, items: page.items.map((item) => ({ ...item, readAt: item.readAt ?? now })) }
        : page,
  );
}
