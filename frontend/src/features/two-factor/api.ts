import type {
  BackupCodesDto,
  CodeOrBackupInput,
  CurrentUserDto,
  TwoFactorSetupDto,
  TwoFactorStatusDto,
} from '@jotia/shared';
import { api } from '../../lib/api';

// Calls to /api/two-factor/* and the second step of the login (one small function per route).

export const TWO_FACTOR_STATUS_KEY = ['two-factor', 'status'] as const;

export const fetchStatus = () => api<TwoFactorStatusDto>('/two-factor/status');

export const setupRequest = () =>
  api<TwoFactorSetupDto>('/two-factor/setup', { method: 'POST', body: {} });

export const enableRequest = (code: string) =>
  api<BackupCodesDto>('/two-factor/enable', { method: 'POST', body: { code } });

export const disableRequest = (input: CodeOrBackupInput) =>
  api<void>('/two-factor/disable', { method: 'POST', body: input });

export const regenerateRequest = (code: string) =>
  api<BackupCodesDto>('/two-factor/backup-codes', { method: 'POST', body: { code } });

// Second step of the login (needs the pending session cookie the password step gave us).
export const completeLoginRequest = (input: CodeOrBackupInput) =>
  api<CurrentUserDto>('/auth/two-factor', { method: 'POST', body: input });

// For the admin user page (F11 adds the button): an admin erases a user's 2FA.
export const resetTwoFactor = (userId: string) =>
  api<void>(`/admin/users/${userId}/two-factor/reset`, { method: 'POST' });
