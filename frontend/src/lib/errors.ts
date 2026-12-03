import type { TFunction } from 'i18next';
import { ApiError } from './api';

// Turns an error into a sentence in the current language.
export function errorMessage(t: TFunction, error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
  return t(`errors.${code}`, { defaultValue: t('errors.INTERNAL_ERROR') });
}

// Field codes look like "TOO_SHORT:8" (code + limit), see shared/src/zod.ts.
export function fieldErrorMessage(t: TFunction, code: string | undefined): string | undefined {
  if (!code) return undefined;
  const [key, limit] = code.split(':');
  return t(`validation.${key}`, { limit, defaultValue: t('validation.INVALID_VALUE') });
}
