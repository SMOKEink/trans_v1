import type { BlockedDto, FriendsListDto, FriendsOfDto, RelationDto } from '@jotia/shared';
import { api } from '../../lib/api';

// Calls to /api/friends/* and /api/blocks (one small function per route).
// Every key starts with "friends": invalidating ['friends'] refreshes all of them at once.
export const FRIENDS_ROOT = ['friends'] as const;
export const friendsKey = ['friends', 'list'] as const;
export const blocksKey = ['friends', 'blocks'] as const;
export const relationKey = (userId: string) => ['friends', 'relation', userId] as const;
export const friendsOfKey = (username: string) => ['friends', 'of', username] as const;

export const fetchFriends = () => api<FriendsListDto>('/friends');
export const fetchBlocks = () => api<BlockedDto>('/blocks');
export const fetchRelation = (userId: string) => api<RelationDto>(`/friends/relation/${userId}`);
export const fetchFriendsOf = (username: string) =>
  api<FriendsOfDto>(`/friends/of/${encodeURIComponent(username)}`);

export const sendRequest = (userId: string) =>
  api<{ status: 'REQUEST_SENT' | 'FRIENDS' }>('/friends/requests', {
    method: 'POST',
    body: { userId },
  });
export const acceptRequest = (userId: string) =>
  api<void>(`/friends/requests/${userId}/accept`, { method: 'POST' });
export const declineRequest = (userId: string) =>
  api<void>(`/friends/requests/${userId}/decline`, { method: 'POST' });
export const cancelRequest = (userId: string) =>
  api<void>(`/friends/requests/${userId}`, { method: 'DELETE' });
export const removeFriend = (userId: string) =>
  api<void>(`/friends/${userId}`, { method: 'DELETE' });
export const blockUser = (userId: string) =>
  api<{ blocked: true }>('/blocks', { method: 'POST', body: { userId } });
export const unblockUser = (userId: string) => api<void>(`/blocks/${userId}`, { method: 'DELETE' });
