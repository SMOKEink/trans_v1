import type { ErrorCode, FieldErrors } from '@jotia/shared';

// The ONE error type our code throws on purpose. The central error handler turns it into
// { error: { code, message, fields? } } with the right HTTP status. Never a sentence for users:
// `code` is translated by the frontend, `message` only helps developers.
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode | string,
    message?: string,
    public readonly fields?: FieldErrors,
    public readonly retryAfterSeconds?: number,
    public readonly details?: Record<string, string>,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code: string = 'VALIDATION_FAILED', fields?: FieldErrors) =>
  new AppError(400, code, 'Bad request', fields);
export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Login required');
export const forbidden = (code: string = 'FORBIDDEN') => new AppError(403, code, 'Not allowed');
export const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');
export const conflict = (code: string = 'CONFLICT') => new AppError(409, code, 'Conflict');
export const payloadTooLarge = () => new AppError(413, 'PAYLOAD_TOO_LARGE', 'Too large');
export const unsupportedMediaType = () =>
  new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported file type');
export const tooManyRequests = (retryAfterSeconds: number) =>
  new AppError(429, 'RATE_LIMITED', 'Too many requests', undefined, retryAfterSeconds);
export const serviceUnavailable = (code: string = 'SERVICE_UNAVAILABLE') =>
  new AppError(503, code, 'Try again later');
