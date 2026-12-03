import type { NextFunction, Request, Response } from 'express';
import { tooManyRequests } from './errors';

// Simple in-memory rate limiter ("fixed window"): at most `limit` hits per key per minute.
// Memory is fine: one backend instance (with several instances we would use Redis).
// Values come from .env (config.ts); tests use their own.
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
  ) {
    // Forget old windows from time to time (unref: never keeps the process alive).
    setInterval(() => this.sweep(), this.windowMs).unref();
  }

  // Counts one hit. Returns 0 if allowed, otherwise the seconds to wait.
  hit(key: string): number {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return 0;
    }
    entry.count += 1;
    return entry.count > this.limit ? Math.ceil((entry.resetAt - now) / 1000) : 0;
  }

  // Checks without counting (e.g. "is this account+IP pair already blocked?").
  isBlocked(key: string): number {
    const entry = this.hits.get(key);
    const now = Date.now();
    if (!entry || entry.resetAt <= now || entry.count < this.limit) return 0;
    return Math.ceil((entry.resetAt - now) / 1000);
  }

  reset(key: string) {
    this.hits.delete(key);
  }

  clear() {
    this.hits.clear();
  }

  private sweep() {
    const now = Date.now();
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}

// Express middleware: one hit per request, key chosen by the route (user id, IP, API key…).
export function rateLimit(limiter: RateLimiter, key: (req: Request) => string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const wait = limiter.hit(key(req));
    if (wait > 0) return next(tooManyRequests(wait));
    next();
  };
}
