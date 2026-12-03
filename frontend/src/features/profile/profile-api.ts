import type { CurrentUserDto, PublicProfileDto, UpdateProfileInput } from '@jotia/shared';
import { api } from '../../lib/api';
import { uploadWithProgress } from '../../lib/upload';

// Calls to /api/users/* (one small function per route).

export const profileKey = (username: string) => ['profile', username] as const;

export const updateProfileRequest = (body: UpdateProfileInput) =>
  api<CurrentUserDto>('/users/me', { method: 'PATCH', body });

export const uploadAvatarRequest = (file: File, onProgress: (percent: number) => void) => {
  const form = new FormData();
  form.append('avatar', file);
  return uploadWithProgress<CurrentUserDto>('/users/me/avatar', form, {
    method: 'PUT',
    onProgress,
  });
};

export const removeAvatarRequest = () =>
  api<CurrentUserDto>('/users/me/avatar', { method: 'DELETE' });

export const fetchPublicProfile = (username: string) =>
  api<PublicProfileDto>(`/users/${encodeURIComponent(username)}`);
