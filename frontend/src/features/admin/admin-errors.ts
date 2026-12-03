import type { TFunction } from 'i18next';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';

// A 403 on a staff action means "your role is too low for this person": say it clearly.
export function adminErrorMessage(t: TFunction, error: unknown): string {
  if (error instanceof ApiError && error.status === 403 && error.code === 'FORBIDDEN') {
    return t('admin.rankTooLow');
  }
  return errorMessage(t, error);
}
