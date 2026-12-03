import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bell, Check, Trash2 } from 'lucide-react';
import type { NotificationDto } from '@jotia/shared';
import { Avatar } from '../../components/ui';
import { timeAgo } from '../../lib/format';
import { notificationTarget, notificationText } from './describe';

// One row of the list (page and bell panel). The sentence is a link to where it belongs; the two
// small buttons (read / delete) are NOT inside the link, so keyboard users reach them separately.
interface NotificationItemProps {
  notification: NotificationDto;
  onOpen: (notification: NotificationDto) => void; // click on the sentence: mark read (+ close panel)
  onMarkRead: (notification: NotificationDto) => void;
  onDelete: (notification: NotificationDto) => void;
}

export function NotificationItem({
  notification,
  onOpen,
  onMarkRead,
  onDelete,
}: NotificationItemProps) {
  const { t, i18n } = useTranslation();
  const unread = notification.readAt === null;
  const target = notificationTarget(notification);
  const sentence = notificationText(t, i18n.language, notification);
  const { actor } = notification;

  const body = (
    <>
      {actor && !actor.deleted ? (
        <Avatar src={actor.avatarUrl} name={actor.username} size="md" />
      ) : actor ? (
        <Avatar name={t('notifications.deletedUser')} size="md" />
      ) : (
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700">
          <Bell aria-hidden="true" className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block break-words ${unread ? 'font-semibold' : ''}`}>
          {unread && <span className="sr-only">{t('notifications.unread')}: </span>}
          {sentence}
        </span>
        <span className="mt-0.5 block text-sm text-muted">
          {timeAgo(notification.updatedAt, i18n.language)}
        </span>
      </span>
    </>
  );
  const bodyClasses =
    'flex min-h-11 flex-1 items-start gap-3 rounded-md p-2 text-ink hover:bg-surface';
  const iconButton =
    'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text hover:bg-surface';

  return (
    <li
      className={`flex items-start gap-1 rounded-md border border-line p-1 ${
        unread ? 'bg-green-50' : 'bg-white'
      }`}
    >
      {target ? (
        <Link to={target} className={bodyClasses} onClick={() => onOpen(notification)}>
          {body}
        </Link>
      ) : (
        <div className={bodyClasses}>{body}</div>
      )}
      {unread && (
        <button
          type="button"
          className={iconButton}
          aria-label={t('notifications.markRead')}
          title={t('notifications.markRead')}
          onClick={() => onMarkRead(notification)}
        >
          <Check aria-hidden="true" className="size-5" />
        </button>
      )}
      <button
        type="button"
        className={iconButton}
        aria-label={t('notifications.delete')}
        title={t('notifications.delete')}
        onClick={() => onDelete(notification)}
      >
        <Trash2 aria-hidden="true" className="size-5" />
      </button>
    </li>
  );
}
