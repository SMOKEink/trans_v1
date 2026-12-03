import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { RowsSkeleton } from '../../components/ui';
import { UnreadBadge } from '../chat/UnreadBadge';
import { NotificationItem } from './NotificationItem';
import { PANEL_SIZE, fetchNotifications, listKey } from './notifications-api';
import { useNotificationActions } from './use-notification-actions';
import { useNotificationCount } from './use-notifications';

// The bell in the navbar: unread counter + a small panel with the latest notifications.
// Keyboard: Enter / Space opens, Escape closes and gives the focus back to the bell, a click
// outside closes too. An incoming notification only changes the counter (no pop-up).
export function NotificationBell() {
  const { t } = useTranslation();
  const unread = useNotificationCount();
  // The panel is open for ONE page: any navigation closes it (no effect needed).
  const [openPath, setOpenPath] = useState<string | null>(null);
  const location = useLocation();
  const open = openPath === location.pathname;
  const setOpen = (value: boolean) => setOpenPath(value ? location.pathname : null);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { markRead, markAllRead, remove } = useNotificationActions();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpenPath(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const list = useQuery({
    queryKey: listKey(1, PANEL_SIZE),
    queryFn: () => fetchNotifications(1, PANEL_SIZE),
    enabled: open,
    staleTime: 0, // always fresh when the panel opens
  });

  const label =
    unread > 99 ? t('notifications.bellLabelMax') : t('notifications.bellLabel', { count: unread });

  return (
    <div
      ref={wrapper}
      className="md:relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={t('notifications.title')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text hover:bg-surface"
      >
        <Bell aria-hidden="true" className="size-6" />
        <UnreadBadge count={unread} />
      </button>
      {open && (
        <section
          id={panelId}
          aria-label={t('notifications.panelTitle')}
          className="fixed inset-x-4 top-16 z-40 max-h-[70vh] overflow-y-auto rounded-md border border-line bg-white p-3 shadow-[var(--shadow-float)] md:absolute md:inset-x-auto md:end-0 md:top-full md:mt-2 md:w-96"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">{t('notifications.panelTitle')}</h2>
            {unread > 0 && (
              <button
                type="button"
                className="min-h-11 rounded-md px-2 text-sm font-medium text-green-600 hover:bg-surface"
                onClick={() => markAllRead.mutate()}
              >
                {t('notifications.markAllRead')}
              </button>
            )}
          </div>
          {list.isPending && <RowsSkeleton count={3} />}
          {list.isError && (
            <p role="alert" className="text-danger">
              {t('notifications.loadFailed')}
            </p>
          )}
          {list.data && list.data.items.length === 0 && (
            <p className="py-6 text-center text-muted">{t('notifications.empty.title')}</p>
          )}
          {list.data && list.data.items.length > 0 && (
            <ul className="flex flex-col gap-2">
              {list.data.items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onOpen={(n) => {
                    if (n.readAt === null) markRead.mutate(n);
                    setOpen(false);
                  }}
                  onMarkRead={(n) => markRead.mutate(n)}
                  onDelete={(n) => remove.mutate(n)}
                />
              ))}
            </ul>
          )}
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="mt-3 flex min-h-11 items-center justify-center rounded-md text-sm font-semibold text-green-600 hover:bg-surface"
          >
            {t('notifications.seeAll')}
          </Link>
        </section>
      )}
    </div>
  );
}
