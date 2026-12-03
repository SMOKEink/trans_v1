import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Ban, UserPlus, Users } from 'lucide-react';
import type { SocialUserDto } from '@jotia/shared';
import { Avatar, Badge, Button, Card, EmptyState, Tabs, RowsSkeleton } from '../../components/ui';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { usePageTitle } from '../../lib/use-page-title';
import {
  acceptRequest,
  blocksKey,
  cancelRequest,
  declineRequest,
  fetchBlocks,
  fetchFriends,
  friendsKey,
  removeFriend,
  unblockUser,
} from './friends-api';
import { ConfirmDialog } from './ConfirmDialog';
import { OnlineDot } from './OnlineDot';
import { useSocialAction } from './use-social-action';

type TabId = 'friends' | 'requests' | 'blocked';

// /friends — my friends (with online dots), friend requests, and the people I blocked.
export default function FriendsPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.friends'));
  const location = useLocation();
  const { data: me } = useCurrentUser();
  const [tab, setTab] = useState<TabId>('friends');
  const friends = useQuery({ queryKey: friendsKey, queryFn: fetchFriends, enabled: !!me });

  // Comfort redirect only: the server refuses these calls to a guest anyway.
  if (me === null) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!me) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;

  const incomingCount = friends.data?.incoming.length ?? 0;
  const tabs = [
    { id: 'friends', label: t('friends.tabs.friends') },
    {
      id: 'requests',
      label: incomingCount
        ? t('friends.tabs.requestsCount', { count: incomingCount })
        : t('friends.tabs.requests'),
    },
    { id: 'blocked', label: t('friends.tabs.blocked') },
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold">{t('pages.friends')}</h1>
      <Tabs
        label={t('friends.tabs.label')}
        tabs={tabs}
        value={tab}
        onChange={(id) => setTab(id as TabId)}
      >
        {friends.error ? (
          <p role="alert" className="py-6 text-center text-danger">
            {errorMessage(t, friends.error)}
          </p>
        ) : !friends.data ? (
          <RowsSkeleton />
        ) : tab === 'friends' ? (
          <FriendsTab friends={friends.data.friends} />
        ) : tab === 'requests' ? (
          <RequestsTab incoming={friends.data.incoming} outgoing={friends.data.outgoing} />
        ) : (
          <BlockedTab />
        )}
      </Tabs>
    </div>
  );
}

// ---------- one row: avatar, name (link to the profile), and the actions on the right ----------

function UserRow({
  user,
  detail,
  children,
}: {
  user: SocialUserDto;
  detail?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Card className="flex flex-wrap items-center gap-3">
        <Avatar src={user.avatarUrl} name={user.username} size="md" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Link
            to={`/u/${user.username}`}
            className="break-words font-medium text-ink hover:underline"
          >
            {user.username}
          </Link>
          {detail}
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </Card>
    </li>
  );
}

// ---------- tab 1: friends ----------

function FriendsTab({
  friends,
}: {
  friends: { user: SocialUserDto; online: boolean; since: string }[];
}) {
  const { t, i18n } = useTranslation();
  const [toRemove, setToRemove] = useState<SocialUserDto | null>(null);
  const remove = useSocialAction(removeFriend, () => 'friends.toast.removed');

  if (friends.length === 0) {
    return (
      <EmptyState
        icon={Users}
        photo="green"
        title={t('friends.empty.friendsTitle')}
        text={t('friends.empty.friendsText')}
        headingLevel="h2"
      />
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-3">
        {friends.map((friend) => (
          <UserRow
            key={friend.user.id}
            user={friend.user}
            detail={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <OnlineDot online={friend.online} />
                <span className="text-sm text-muted">
                  {t('friends.since', { date: formatDate(friend.since, i18n.language) })}
                </span>
              </span>
            }
          >
            <Button variant="secondary" size="sm" onClick={() => setToRemove(friend.user)}>
              {t('friends.remove')}
            </Button>
          </UserRow>
        ))}
      </ul>
      <ConfirmDialog
        open={toRemove !== null}
        title={t('friends.removeTitle')}
        text={t('friends.removeText', { name: toRemove?.username })}
        confirmLabel={t('friends.remove')}
        onConfirm={() => toRemove && remove.mutate(toRemove.id)}
        onClose={() => setToRemove(null)}
      />
    </>
  );
}

// ---------- tab 2: requests ----------

function RequestsTab({
  incoming,
  outgoing,
}: {
  incoming: { user: SocialUserDto; createdAt: string }[];
  outgoing: { user: SocialUserDto; createdAt: string }[];
}) {
  const { t } = useTranslation();
  const accept = useSocialAction(acceptRequest, () => 'friends.toast.accepted');
  const decline = useSocialAction(declineRequest, () => 'friends.toast.declined');
  const cancel = useSocialAction(cancelRequest, () => 'friends.toast.cancelled');

  if (incoming.length === 0 && outgoing.length === 0) {
    return (
      <EmptyState
        icon={UserPlus}
        title={t('friends.empty.requestsTitle')}
        text={t('friends.empty.requestsText')}
      />
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {incoming.length > 0 && (
        <section aria-labelledby="incoming-title" className="flex flex-col gap-3">
          <h2 id="incoming-title" className="flex items-center gap-2 text-lg font-semibold">
            {t('friends.incoming')} <Badge tone="green">{incoming.length}</Badge>
          </h2>
          <ul className="flex flex-col gap-3">
            {incoming.map(({ user }) => (
              <UserRow key={user.id} user={user}>
                <Button size="sm" loading={accept.isPending} onClick={() => accept.mutate(user.id)}>
                  {t('friends.accept')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={decline.isPending}
                  onClick={() => decline.mutate(user.id)}
                >
                  {t('friends.decline')}
                </Button>
              </UserRow>
            ))}
          </ul>
        </section>
      )}
      {outgoing.length > 0 && (
        <section aria-labelledby="outgoing-title" className="flex flex-col gap-3">
          <h2 id="outgoing-title" className="text-lg font-semibold">
            {t('friends.outgoing')}
          </h2>
          <ul className="flex flex-col gap-3">
            {outgoing.map(({ user }) => (
              <UserRow key={user.id} user={user}>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={cancel.isPending}
                  onClick={() => cancel.mutate(user.id)}
                >
                  {t('friends.cancelRequest')}
                </Button>
              </UserRow>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------- tab 3: blocked ----------

function BlockedTab() {
  const { t } = useTranslation();
  const blocks = useQuery({ queryKey: blocksKey, queryFn: fetchBlocks });
  const unblock = useSocialAction(unblockUser, () => 'friends.toast.unblocked');

  if (blocks.error) {
    return (
      <p role="alert" className="py-6 text-center text-danger">
        {errorMessage(t, blocks.error)}
      </p>
    );
  }
  if (!blocks.data) {
    return <RowsSkeleton />;
  }
  if (blocks.data.blocks.length === 0) {
    return (
      <EmptyState
        icon={Ban}
        title={t('friends.empty.blockedTitle')}
        text={t('friends.empty.blockedText')}
      />
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {blocks.data.blocks.map(({ user }) => (
        <UserRow key={user.id} user={user}>
          <Button
            size="sm"
            variant="secondary"
            loading={unblock.isPending}
            onClick={() => unblock.mutate(user.id)}
          >
            {t('friends.unblock')}
          </Button>
        </UserRow>
      ))}
    </ul>
  );
}
