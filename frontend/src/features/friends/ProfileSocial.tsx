import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Avatar, Button, Card } from '../../components/ui';
import { useCurrentUser } from '../../lib/current-user';
import {
  acceptRequest,
  blockUser,
  cancelRequest,
  declineRequest,
  fetchFriendsOf,
  fetchRelation,
  friendsOfKey,
  relationKey,
  removeFriend,
  sendRequest,
  unblockUser,
} from './friends-api';
import { ConfirmDialog } from './ConfirmDialog';
import { OnlineDot } from './OnlineDot';
import { useSocialAction } from './use-social-action';

// What a LOGGED-IN visitor can do on somebody's public profile, and see only if they are friends.
// Guests and the owner of the profile get nothing here (the server refuses them too).

function useRelation(profileId: string) {
  const { data: viewer } = useCurrentUser();
  const enabled = !!viewer && viewer.id !== profileId;
  const query = useQuery({
    queryKey: relationKey(profileId),
    queryFn: () => fetchRelation(profileId),
    enabled,
  });
  return enabled ? query.data : undefined;
}

export function FriendActions({ profileId, username }: { profileId: string; username: string }) {
  const { t } = useTranslation();
  const relation = useRelation(profileId);
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null);
  const add = useSocialAction(sendRequest, (result) =>
    result.status === 'FRIENDS' ? 'friends.toast.nowFriends' : 'friends.toast.requestSent',
  );
  const accept = useSocialAction(acceptRequest, () => 'friends.toast.accepted');
  const decline = useSocialAction(declineRequest, () => 'friends.toast.declined');
  const cancel = useSocialAction(cancelRequest, () => 'friends.toast.cancelled');
  const remove = useSocialAction(removeFriend, () => 'friends.toast.removed');
  const block = useSocialAction(blockUser, () => 'friends.toast.blocked');
  const unblock = useSocialAction(unblockUser, () => 'friends.toast.unblocked');

  if (!relation || relation.status === 'SELF') return null;
  const busy = [add, accept, decline, cancel, remove, block, unblock].some((m) => m.isPending);

  return (
    <div className="flex flex-col items-start gap-2">
      {relation.status === 'FRIENDS' && <OnlineDot online={relation.online ?? false} />}
      <div className="flex flex-wrap gap-2">
        {relation.status === 'NONE' && (
          <Button size="sm" disabled={busy} onClick={() => add.mutate(profileId)}>
            {t('friends.add')}
          </Button>
        )}
        {relation.status === 'REQUEST_SENT' && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => cancel.mutate(profileId)}
          >
            {t('friends.cancelRequest')}
          </Button>
        )}
        {relation.status === 'REQUEST_RECEIVED' && (
          <>
            <Button size="sm" disabled={busy} onClick={() => accept.mutate(profileId)}>
              {t('friends.accept')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => decline.mutate(profileId)}
            >
              {t('friends.decline')}
            </Button>
          </>
        )}
        {relation.status === 'FRIENDS' && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirm('remove')}
          >
            {t('friends.remove')}
          </Button>
        )}
        {relation.status === 'BLOCKED' ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => unblock.mutate(profileId)}
          >
            {t('friends.unblock')}
          </Button>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm('block')}>
            {t('friends.block')}
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirm === 'remove'}
        title={t('friends.removeTitle')}
        text={t('friends.removeText', { name: username })}
        confirmLabel={t('friends.remove')}
        onConfirm={() => remove.mutate(profileId)}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'block'}
        title={t('friends.blockTitle')}
        text={t('friends.blockText', { name: username })}
        confirmLabel={t('friends.block')}
        onConfirm={() => block.mutate(profileId)}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

// "Friends of <name>": shown to the owner and to their friends only.
export function FriendsSection({
  profileId,
  username,
  isMe,
}: {
  profileId: string;
  username: string;
  isMe: boolean;
}) {
  const { t } = useTranslation();
  const relation = useRelation(profileId);
  const allowed = isMe || relation?.status === 'FRIENDS';
  const { data } = useQuery({
    queryKey: friendsOfKey(username),
    queryFn: () => fetchFriendsOf(username),
    enabled: allowed,
  });
  if (!allowed || !data) return null;

  return (
    <section aria-labelledby="friends-title" className="flex flex-col gap-3">
      <h2 id="friends-title" className="text-xl font-semibold">
        {t('friends.sectionTitle')}
      </h2>
      {data.friends.length === 0 ? (
        <p className="text-muted">{t('friends.sectionEmpty')}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.friends.map((friend) => (
            <li key={friend.id}>
              <Card className="flex items-center gap-3">
                <Avatar src={friend.avatarUrl} name={friend.username} size="md" />
                <Link
                  to={`/u/${friend.username}`}
                  className="min-w-0 break-words font-medium hover:underline"
                >
                  {friend.username}
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
