import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { NotificationDto, Page } from '@jotia/shared';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage } from '../../lib/errors';
import {
  NOTIFICATIONS_ROOT,
  applyAllRead,
  countKey,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications-api';

// The three things a user can do with notifications. The screen changes at once (the cache is
// patched), then everything is refetched from the server (it is always right).
export function useNotificationActions() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_ROOT });

  // Opening a notification also marks it read; if that fails nobody needs a message: the next
  // refetch shows the truth.
  const markRead = useMutation({
    mutationFn: (notification: NotificationDto) => markNotificationRead(notification.id),
    onMutate: (notification) => {
      if (notification.readAt !== null) return;
      const now = new Date().toISOString();
      queryClient.setQueryData<{ count: number }>(countKey, (old) =>
        old ? { count: Math.max(old.count - 1, 0) } : old,
      );
      queryClient.setQueriesData<Page<NotificationDto>>(
        { queryKey: ['notifications', 'list'] },
        (page) =>
          page
            ? {
                ...page,
                items: page.items.map((item) =>
                  item.id === notification.id ? { ...item, readAt: now } : item,
                ),
              }
            : page,
      );
    },
    onSettled: refresh,
  });

  const markAllRead = useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: () => applyAllRead(queryClient),
    onSuccess: () => toast.success(t('notifications.toast.allRead')),
    onError: (error) => toast.error(errorMessage(t, error)),
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (notification: NotificationDto) => deleteNotification(notification.id),
    onSuccess: () => toast.success(t('notifications.toast.deleted')),
    onError: (error) => toast.error(errorMessage(t, error)),
    onSettled: refresh,
  });

  return { markRead, markAllRead, remove };
}
