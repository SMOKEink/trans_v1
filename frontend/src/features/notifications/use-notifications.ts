import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../../lib/current-user';
import { useSocketEvent } from '../../lib/socket-context';
import { applyIncoming, countKey, fetchNotificationCount } from './notifications-api';

// Number of unread notifications, for the bell. Loaded once; a live "notification:new" updates
// the cache (counter + cached lists) with no pop-up (design §8). Guests never ask.
// After a reconnect the socket provider refetches every query, so a missed event is repaired.
export function useNotificationCount(): number {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: countKey, queryFn: fetchNotificationCount, enabled: !!user });
  useSocketEvent('notification:new', (notification) => applyIncoming(queryClient, notification));
  return user ? (query.data?.count ?? 0) : 0;
}
