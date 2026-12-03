import { useEffect, useRef } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { ButtonLink, Spinner } from '../../components/ui';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { conversationKey, inboxKey, startConversation } from './chat-api';
import { InboxList } from './InboxList';
import { ThreadView } from './ThreadView';

// /messages and /messages/:id (one page: two columns on a wide screen, one column on a phone).
// /messages?listing=<id> is what the "Contact the seller" button links to: it starts (or opens)
// the conversation about that listing, then moves to /messages/<conversation id>.
export default function ChatPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.messages'));
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const { data: me } = useCurrentUser();

  // Comfort redirect only: the server refuses these calls to a guest anyway.
  if (me === null) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (!me) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;

  const listingId = search.get('listing');
  if (!id && listingId) return <StartFromListing listingId={listingId} />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className={`text-2xl font-semibold ${id ? 'sr-only md:not-sr-only' : ''}`}>
        {t('pages.messages')}
      </h1>
      <div className="grid gap-4 md:grid-cols-[20rem_1fr]">
        <div className={id ? 'hidden md:block' : ''}>
          <InboxList activeId={id} />
        </div>
        <div className={id ? '' : 'hidden md:block'}>
          {id ? (
            <ThreadView key={id} id={id} meId={me.id} />
          ) : (
            <p className="flex items-center justify-center gap-2 rounded-md border border-dashed border-line py-24 text-muted">
              <MessageCircle aria-hidden="true" className="size-5" />
              {t('chat.selectConversation')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StartFromListing({ listingId }: { listingId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const started = useRef(false);
  const start = useMutation({
    mutationFn: () => startConversation(listingId),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationKey(conversation.id), conversation);
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      void navigate(`/messages/${conversation.id}`, { replace: true });
    },
  });
  const { mutate } = start;
  useEffect(() => {
    // Once only (React StrictMode runs effects twice in development; the server is idempotent anyway).
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  if (start.error) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
        <h1 className="text-xl font-semibold">{t('chat.startFailedTitle')}</h1>
        <p role="alert" className="text-text">
          {errorMessage(t, start.error)}
        </p>
        <div className="flex gap-2">
          <ButtonLink to={`/listings/${listingId}`} variant="secondary">
            {t('chat.viewListing')}
          </ButtonLink>
          <Link to="/messages" className="inline-flex min-h-11 items-center px-3 underline">
            {t('chat.backToInbox')}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-24 text-muted">
      <Spinner />
      <p>{t('chat.starting')}</p>
    </div>
  );
}
