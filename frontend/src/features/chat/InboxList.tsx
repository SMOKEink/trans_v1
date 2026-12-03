import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MessageCircle, Paperclip } from 'lucide-react';
import type { ConversationDto } from '@jotia/shared';
import {
  Avatar,
  ButtonLink,
  DEFAULT_LISTING_IMAGE,
  EmptyState,
  StatusBadge,
  RowsSkeleton,
} from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { isolate, timeAgo } from '../../lib/format';
import { useSocketEvent } from '../../lib/socket-context';
import { fetchInbox, inboxKey } from './chat-api';

// The list of my conversations (newest first). Refreshed live.
export function InboxList({ activeId }: { activeId?: string | undefined }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const inbox = useQuery({ queryKey: inboxKey, queryFn: fetchInbox });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: inboxKey });
  useSocketEvent('message:new', refresh);
  useSocketEvent('conversation:changed', refresh);

  if (inbox.error) {
    return (
      <p role="alert" className="py-6 text-center text-danger">
        {errorMessage(t, inbox.error)}
      </p>
    );
  }
  if (!inbox.data) {
    return <RowsSkeleton />;
  }
  if (inbox.data.items.length === 0) {
    return (
      <EmptyState
        icon={MessageCircle}
        photo="green"
        title={t('chat.empty.title')}
        text={t('chat.empty.text')}
        action={<ButtonLink to="/">{t('chat.empty.action')}</ButtonLink>}
        headingLevel="h2"
      />
    );
  }
  return (
    <ul aria-label={t('chat.inboxLabel')} className="flex flex-col gap-2">
      {inbox.data.items.map((conversation) => (
        <InboxItem
          key={conversation.id}
          conversation={conversation}
          active={conversation.id === activeId}
        />
      ))}
    </ul>
  );
}

function InboxItem({ conversation, active }: { conversation: ConversationDto; active: boolean }) {
  const { t, i18n } = useTranslation();
  const { listing, otherUser, lastMessage, unreadCount } = conversation;
  const name = otherUser.deleted ? t('chat.deletedUser') : otherUser.username;
  const preview = lastMessage ? (lastMessage.body ? lastMessage.body : t('chat.fileMessage')) : '';
  return (
    <li>
      <Link
        to={`/messages/${conversation.id}`}
        aria-current={active ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-md border p-3 hover:bg-surface ${
          active ? 'border-green-700 bg-surface' : 'border-line bg-white'
        }`}
      >
        <img
          src={listing.coverThumbUrl ?? DEFAULT_LISTING_IMAGE}
          alt=""
          loading="lazy"
          className="size-14 shrink-0 rounded-md bg-line object-cover"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <p dir="auto" className="truncate font-semibold text-ink">
              {listing.title}
            </p>
            <StatusBadge status={listing.status} />
          </div>
          <p className="flex items-center gap-2 text-sm text-text">
            <Avatar src={otherUser.avatarUrl} name={name} size="sm" />
            <span className="truncate">{name}</span>
          </p>
          {lastMessage && (
            <p
              className={`flex items-center gap-1 text-sm ${unreadCount ? 'font-semibold text-ink' : 'text-muted'}`}
            >
              {!lastMessage.body && <Paperclip aria-hidden="true" className="size-4 shrink-0" />}
              <span dir="auto" className="truncate">
                {lastMessage.senderId !== otherUser.id
                  ? t('chat.you', { text: isolate(preview, i18n.language) })
                  : preview}
              </span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted">
          {lastMessage && <span>{timeAgo(lastMessage.createdAt, i18n.language)}</span>}
          {unreadCount > 0 && (
            <span
              aria-label={t('chat.unreadBadge', { count: unreadCount })}
              className="min-w-5 rounded-full bg-green-700 px-1.5 text-center text-xs font-bold leading-5 text-white"
            >
              {unreadCount}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}
