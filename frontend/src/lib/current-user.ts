import { useQuery } from '@tanstack/react-query';
import type { CurrentUserDto } from '@jotia/shared';
import { api } from './api';

// Who is logged in? One shared query used by the whole app (navbar, guards, pages).
// - data === null      → guest
// - data === undefined → still loading (or the server could not be reached)
// After login / logout / profile changes: queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY }).
export const CURRENT_USER_KEY = ['auth', 'me'] as const;

// GET /api/auth/session always answers 200 ({ user: null } for guests): no console error for guests.
export async function fetchCurrentUser(): Promise<CurrentUserDto | null> {
  const { user } = await api<{ user: CurrentUserDto | null }>('/auth/session');
  return user;
}

export function useCurrentUser() {
  return useQuery({ queryKey: CURRENT_USER_KEY, queryFn: fetchCurrentUser, staleTime: 60_000 });
}

export async function logout() {
  await api<void>('/auth/logout', { method: 'POST' });
}
