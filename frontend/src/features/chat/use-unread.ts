import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../../lib/current-user';
import { useSocketEvent } from '../../lib/socket-context';
import { fetchUnreadCount, unreadKey } from './chat-api';

// Total unread messages, for the badge on the "Messages" link (navbar + phone bar).
// Loaded once, refreshed when a message arrives or when I read / delete a conversation
// (maybe in another tab). Guests never ask.
export function useUnreadCount(): number {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: unreadKey, queryFn: fetchUnreadCount, enabled: !!user });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: unreadKey });
  useSocketEvent('message:new', refresh);
  useSocketEvent('conversation:changed', refresh);
  return user ? (query.data?.count ?? 0) : 0;
}
