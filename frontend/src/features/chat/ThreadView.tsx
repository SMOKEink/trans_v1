import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Info, Trash2 } from 'lucide-react';
import type { ConversationDto } from '@jotia/shared';
import { Avatar, Button, StatusBadge, RowsSkeleton } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useSocketEvent } from '../../lib/socket-context';
import { usePageTitle } from '../../lib/use-page-title';
import { NotFoundPage } from '../../pages/NotFoundPage';
import {
  addToCache,
  conversationKey,
  deleteAttachment,
  fetchConversation,
  fetchMessages,
  flattenMessages,
  hideConversation,
  inboxKey,
  markRead,
  messagesKey,
  patchInCache,
  unreadKey,
} from './chat-api';
import { Composer } from './Composer';
import { ConfirmDialog } from './ConfirmDialog';
import { MessageBubble } from './MessageBubble';

// /messages/:id — the header (listing + other person), the messages, the composer.
export function ThreadView({ id, meId }: { id: string; meId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const header = useQuery({
    queryKey: conversationKey(id),
    queryFn: () => fetchConversation(id),
    retry: false,
  });
  const conversation = header.data;
  usePageTitle(conversation?.listing.title ?? t('pages.conversation'));

  const history = useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam }) => fetchMessages(id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    refetchOnMount: 'always', // anything pushed while I was elsewhere is picked up
    retry: false,
  });
  const messages = flattenMessages(history.data);

  // "I am looking at it": the unread count of this conversation goes back to 0.
  const read = useMutation({
    mutationFn: () => markRead(id),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: conversationKey(id) });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      void queryClient.invalidateQueries({ queryKey: unreadKey });
    },
  });
  const unread = conversation?.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0 && !read.isPending) read.mutate();
    // `read` is a new object every render: only the unread count must trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  // ---------- live ----------
  useSocketEvent('message:new', ({ conversationId, message }) => {
    void queryClient.invalidateQueries({ queryKey: inboxKey });
    if (conversationId !== id) return;
    addToCache(queryClient, message); // duplicates (same id) are ignored there
    if (message.senderId !== meId && !read.isPending) read.mutate();
  });
  useSocketEvent('message:updated', ({ conversationId, message }) => {
    if (conversationId === id) patchInCache(queryClient, message);
  });
  // A removal / ban / block may have made this conversation read-only: look again.
  useSocketEvent('notification:new', () => {
    void queryClient.invalidateQueries({ queryKey: conversationKey(id) });
  });

  // ---------- scrolling ----------
  const box = useRef<HTMLDivElement>(null);
  const lastSeen = useRef<string | null>(null);
  const lastId = messages.at(-1)?.id ?? null;
  useEffect(() => {
    const element = box.current;
    if (!element || lastId === null || lastId === lastSeen.current) return;
    const first = lastSeen.current === null;
    const mine = messages.at(-1)?.senderId === meId;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 200;
    lastSeen.current = lastId;
    // On open and on my own send: always jump to the newest. For their message: only if I am already at the bottom.
    if (first || mine || nearBottom) element.scrollTop = element.scrollHeight;
  }, [lastId, messages, meId]);

  const toast = useToast();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const hide = useMutation({
    mutationFn: () => hideConversation(id),
    onSuccess: () => {
      toast.success(t('chat.deleted'));
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      void queryClient.invalidateQueries({ queryKey: unreadKey });
      void navigate('/messages');
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });
  const removeFile = useMutation({
    mutationFn: deleteAttachment,
    onSuccess: () => {
      toast.success(t('chat.attachment.toastDeleted'));
      void queryClient.invalidateQueries({ queryKey: messagesKey(id) }); // the push also patches it
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  if (header.error instanceof ApiError && [400, 404].includes(header.error.status)) {
    return <NotFoundPage />;
  }
  if (header.error) {
    return (
      <p role="alert" className="py-10 text-center text-danger">
        {errorMessage(t, header.error)}
      </p>
    );
  }
  if (!conversation) {
    return <RowsSkeleton />;
  }

  return (
    <section
      aria-label={t('chat.conversationWith', { name: otherName(conversation, t) })}
      className="flex h-[calc(100dvh-13rem)] min-h-96 flex-col overflow-hidden rounded-md border border-line bg-white"
    >
      <ThreadHeader conversation={conversation} onDelete={() => setConfirmDelete(true)} />
      {!conversation.canSend && (
        <p
          role="status"
          className="flex items-start gap-2 bg-amber/10 px-4 py-2 text-sm text-amber"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t(`chat.readOnly.${conversation.cannotSendReason ?? 'UNKNOWN'}`)}
        </p>
      )}

      <div ref={box} className="flex-1 overflow-y-auto px-3 py-4">
        {history.hasNextPage && (
          <div className="mb-3 flex justify-center">
            <Button
              variant="ghost"
              size="sm"
              loading={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {history.isFetchingNextPage ? t('chat.loadingOlder') : t('chat.loadOlder')}
            </Button>
          </div>
        )}
        {history.error ? (
          <p role="alert" className="text-center text-danger">
            {errorMessage(t, history.error)}
          </p>
        ) : history.isPending ? (
          <RowsSkeleton />
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-muted">{t('chat.emptyThread')}</p>
        ) : (
          <ul aria-label={t('chat.messageList')} className="flex flex-col gap-2">
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                mine={message.senderId === meId}
                onDeleteFile={(attachmentId) => removeFile.mutate(attachmentId)}
              />
            ))}
          </ul>
        )}
      </div>

      <Composer
        conversationId={id}
        canSend={conversation.canSend}
        onSent={() => {
          if (box.current) box.current.scrollTop = box.current.scrollHeight;
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={t('chat.deleteTitle')}
        text={t('chat.deleteText')}
        confirmLabel={t('chat.deleteConfirm')}
        onConfirm={() => hide.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </section>
  );
}

const otherName = (conversation: ConversationDto, t: (key: string) => string) =>
  conversation.otherUser.deleted ? t('chat.deletedUser') : conversation.otherUser.username;

function ThreadHeader({
  conversation,
  onDelete,
}: {
  conversation: ConversationDto;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { listing, otherUser } = conversation;
  const name = otherName(conversation, t);
  return (
    <header className="flex items-center gap-3 border-b border-line px-3 py-2">
      <Link
        to="/messages"
        aria-label={t('chat.backToInbox')}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text hover:bg-surface md:hidden"
      >
        <ArrowLeft aria-hidden="true" className="size-5 rtl:-scale-x-100" />
      </Link>
      <Avatar src={otherUser.avatarUrl} name={name} size="md" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate font-semibold text-ink">{name}</p>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-text">
          {listing.status === 'REMOVED' ? (
            <span dir="auto" className="truncate">
              {listing.title}
            </span>
          ) : (
            <Link
              to={`/listings/${listing.id}`}
              dir="auto"
              className="truncate underline"
              title={t('chat.viewListing')}
            >
              {listing.title}
            </Link>
          )}
          <StatusBadge status={listing.status} />
        </p>
      </div>
      <Button variant="ghost" onClick={onDelete} aria-label={t('chat.deleteConversation')}>
        <Trash2 aria-hidden="true" className="size-5" />
      </Button>
    </header>
  );
}
