import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { Button, EmptyState, Pagination, RowsSkeleton } from '../../components/ui';
import { usePageTitle } from '../../lib/use-page-title';
import { RequireLogin } from '../listings/RequireLogin';
import { NotificationItem } from './NotificationItem';
import {
  PAGE_SIZE,
  countKey,
  fetchNotificationCount,
  fetchNotifications,
  listKey,
} from './notifications-api';
import { useNotificationActions } from './use-notification-actions';

// /notifications — everything that happened TO me, newest first, with paging.
export default function NotificationsPage() {
  return <RequireLogin>{() => <Content />}</RequireLogin>;
}

function Content() {
  const { t } = useTranslation();
  usePageTitle(t('notifications.title'));
  const [page, setPage] = useState(1);
  const { markRead, markAllRead, remove } = useNotificationActions();
  const list = useQuery({
    queryKey: listKey(page, PAGE_SIZE),
    queryFn: () => fetchNotifications(page, PAGE_SIZE),
    placeholderData: (previous) => previous,
  });
  // Same query as the bell: already in the cache, kept up to date by the live events.
  const count = useQuery({ queryKey: countKey, queryFn: fetchNotificationCount });
  const unread = count.data?.count ?? 0;
  const pageCount = list.data ? Math.max(Math.ceil(list.data.total / PAGE_SIZE), 1) : 1;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{t('notifications.title')}</h1>
        <Button
          variant="secondary"
          disabled={unread === 0 || markAllRead.isPending}
          onClick={() => markAllRead.mutate()}
        >
          {t('notifications.markAllRead')}
        </Button>
      </div>

      {list.isPending && <RowsSkeleton />}
      {list.isError && (
        <p role="alert" className="text-danger">
          {t('notifications.loadFailed')}
        </p>
      )}
      {list.data && list.data.items.length === 0 && (
        <EmptyState
          icon={Bell}
          photo="detail"
          title={t('notifications.empty.title')}
          text={t('notifications.empty.text')}
        />
      )}
      {list.data && list.data.items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {list.data.items.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              onOpen={(n) => n.readAt === null && markRead.mutate(n)}
              onMarkRead={(n) => markRead.mutate(n)}
              onDelete={(n) => remove.mutate(n)}
            />
          ))}
        </ul>
      )}
      <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
    </div>
  );
}
