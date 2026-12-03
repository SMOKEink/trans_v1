import type { MessageDto } from './chat';
import type { NotificationDto } from './notifications';

// Socket.IO is used ONLY from server to browser (design §4). Events are named "domain:action".
// After a reconnect the frontend refetches over HTTP (it may have missed events).
// Features ADD their events here.

export interface ServerToClientEvents {
  'notification:new': (notification: NotificationDto) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  // A message (text or file) was saved: sent to both members, all their tabs.
  'message:new': (payload: { conversationId: string; message: MessageDto }) => void;
  // A message changed (its file was deleted): same shape, the client replaces it by id.
  'message:updated': (payload: { conversationId: string; message: MessageDto }) => void;
  // My read / hidden state of a conversation changed (maybe in another tab): refetch counts + inbox.
  'conversation:changed': (payload: { conversationId: string }) => void;
  'session:closed': () => void;
  // Friendships or blocks changed (request, accept, remove, block…): refetch the friends data.
  'friends:changed': () => void;
}

// The browser never sends application events (everything goes through HTTP).
export type ClientToServerEvents = Record<string, never>;

// Room of one user (all their open tabs/devices).
export const userRoom = (userId: string) => `user:${userId}`;
