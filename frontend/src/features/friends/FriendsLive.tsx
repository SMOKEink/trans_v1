import { useQueryClient } from '@tanstack/react-query';
import type { FriendsListDto, RelationDto } from '@jotia/shared';
import { useSocketEvent } from '../../lib/socket-context';
import { FRIENDS_ROOT, friendsKey, relationKey } from './friends-api';

// Keeps the cached friends data in step with what the server pushes. Renders nothing.
export function FriendsLive() {
  const queryClient = useQueryClient();

  // A friend went online / offline: patch the cached data (no request needed).
  useSocketEvent('presence:update', ({ userId, online }) => {
    queryClient.setQueryData<FriendsListDto>(friendsKey, (old) =>
      old
        ? {
            ...old,
            friends: old.friends.map((f) => (f.user.id === userId ? { ...f, online } : f)),
          }
        : old,
    );
    queryClient.setQueryData<RelationDto>(relationKey(userId), (old) =>
      old?.status === 'FRIENDS' ? { ...old, online } : old,
    );
  });

  // Something changed in my friendships (request, accept, remove, block): fetch again.
  useSocketEvent('friends:changed', () => {
    void queryClient.invalidateQueries({ queryKey: FRIENDS_ROOT });
  });

  return null;
}
