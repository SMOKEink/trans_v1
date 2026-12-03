import type { NextFunction, Request, Response } from 'express';
import { badRequest } from '../lib/errors';

// PostgreSQL cannot store the NUL character (\u0000) in text: a value containing it would make the
// database throw → a 500. So we refuse it for EVERY route, before any handler runs: one rule instead of
// remembering it in each Zod schema. (Found by the garbage-input tests.)
export function rejectNulCharacters(req: Request, _res: Response, next: NextFunction) {
  const where = findNul(req.body, 'body') ?? findNul(req.query, 'query');
  if (where) return next(badRequest('VALIDATION_FAILED', { [where]: 'INVALID_CHARACTER' }));
  next();
}

function findNul(value: unknown, path: string, depth = 0): string | null {
  if (depth > 20) return null; // express.json already limits the body size
  if (typeof value === 'string') return value.includes('\u0000') ? path : null;
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key.includes('\u0000')) return path;
      const found = findNul(child, `${path}.${key}`, depth + 1);
      if (found) return found;
    }
  }
  return null;
}
