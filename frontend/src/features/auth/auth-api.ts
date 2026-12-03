import type { CurrentUserDto, Language, SessionDto, TwoFactorRequiredDto } from '@jotia/shared';
import { api } from '../../lib/api';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { queryClient } from '../../lib/query-client';
import { changeLanguage, type AppLanguage } from '../../i18n';

// Calls to /api/auth/* (one small function per route).

export const SESSIONS_KEY = ['auth', 'sessions'] as const;

export const signupRequest = (body: {
  email: string;
  username: string;
  password: string;
  language: Language;
}) => api<CurrentUserDto>('/auth/signup', { method: 'POST', body });

export const loginRequest = (body: { email: string; password: string }) =>
  api<CurrentUserDto | TwoFactorRequiredDto>('/auth/login', { method: 'POST', body });

export const fetchSessions = () => api<SessionDto[]>('/auth/sessions');

export const endSessionRequest = (id: string) =>
  api<void>(`/auth/sessions/${id}`, { method: 'DELETE' });

export const logoutOthersRequest = () =>
  api<void>('/auth/sessions/logout-others', { method: 'POST' });

export const changePasswordRequest = (body: { currentPassword: string; newPassword: string }) =>
  api<void>('/auth/password', { method: 'POST', body });

export const changeEmailRequest = (body: { currentPassword: string; email: string }) =>
  api<CurrentUserDto>('/auth/email', { method: 'POST', body });

export const saveLanguageRequest = (language: Language) =>
  api<CurrentUserDto>('/auth/me/language', { method: 'PATCH', body: { language } });

// After a successful login / signup: remember the user, use THEIR language, refresh the cache.
export async function applyLoggedInUser(user: CurrentUserDto) {
  queryClient.setQueryData(CURRENT_USER_KEY, user);
  await changeLanguage(user.language.toLowerCase() as AppLanguage);
  await queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY });
}

// "?next=/some/page" is only followed when it is a path on OUR site (never "//evil.com", never "https://…").
export function safeNext(next: string | null): string {
  if (next && /^\/(?![/\\])/.test(next) && !next.includes('\\')) return next;
  return '/';
}
