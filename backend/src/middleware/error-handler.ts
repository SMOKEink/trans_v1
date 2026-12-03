import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

// The ONE place where errors become HTTP responses: { error: { code, message, fields? } }.
// Bad input → 4xx. A 500 only happens for a real bug (and is logged with the request ID).
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const appError = toAppError(error);
  if (appError.status >= 500) {
    req.log?.error({ err: error }, 'request failed');
    if (!req.log) logger.error({ err: error }, 'request failed');
  }
  if (appError.retryAfterSeconds) res.set('Retry-After', String(appError.retryAfterSeconds));
  if (res.headersSent) return;
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.fields ? { fields: appError.fields } : {}),
      ...(appError.details ? { details: appError.details } : {}),
    },
  });
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  // Errors from express.json() and other body parsers.
  const err = error as { type?: string; status?: number };
  if (err?.type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'Invalid JSON');
  if (err?.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Too large');
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    return new AppError(err.status, 'VALIDATION_FAILED', 'Bad request');
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return new AppError(409, 'CONFLICT', 'Already exists');
    if (error.code === 'P2025') return new AppError(404, 'NOT_FOUND', 'Not found');
    if (error.code === 'P2028' || error.code === 'P2034' || error.code === 'P1001') {
      return new AppError(503, 'SERVICE_UNAVAILABLE', 'Try again later');
    }
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }

  return new AppError(500, 'INTERNAL_ERROR', 'Internal error');
}
