import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { LIMITS } from '@jotia/shared';
import { config } from './config';
import { AppError, payloadTooLarge } from './errors';
import { RateLimiter, rateLimit } from './rate-limit';

// Multipart upload middleware, reusable by every feature (avatar, listing photos, chat files).
// - memory storage: the file stays in RAM (max 5 MB, one file per request) so we can check its
//   real type and re-encode it before anything is written to disk;
// - nginx already refuses bodies above 6 MB; this is the second, exact limit (5 MB);
// - any multer problem becomes a clean 4xx with one of our codes (never a 500).

// Uploads per user per minute (RATE_UPLOAD_PER_MIN). Shared by all upload routes.
export const uploadLimiter = new RateLimiter(config.RATE_UPLOAD_PER_MIN);
export const uploadRateLimit = rateLimit(
  uploadLimiter,
  (req) => req.user?.id ?? req.ip ?? 'unknown',
);

const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.uploadMaxBytes, files: 1, fields: 0, parts: 2 },
});

// `singleUpload('avatar')` → req.file holds the file (undefined when none was sent).
export function singleUpload(fieldName: string): RequestHandler {
  const handler = uploader.single(fieldName);
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, (error?: unknown) => {
      if (!error) return next();
      next(toAppError(error, fieldName));
    });
  };
}

function toAppError(error: unknown, fieldName: string): unknown {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return payloadTooLarge();
    // Wrong field name, two files, or a text field we do not accept.
    return new AppError(400, 'UNEXPECTED_FILE', 'Unexpected file or field', {
      [fieldName]: 'UNEXPECTED_FILE',
    });
  }
  // Broken multipart body (missing boundary, cut in the middle…): the client's fault.
  if (error instanceof Error && !(error instanceof AppError)) {
    return new AppError(400, 'INVALID_UPLOAD', 'Invalid upload');
  }
  return error;
}

// The uploaded file, or 400 FILE_REQUIRED when the request had none.
export function requireFile(req: Request, fieldName: string): Buffer {
  if (!req.file) {
    throw new AppError(400, 'FILE_REQUIRED', 'No file', { [fieldName]: 'REQUIRED' });
  }
  return req.file.buffer;
}
