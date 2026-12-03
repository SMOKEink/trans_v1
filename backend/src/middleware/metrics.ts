import type { NextFunction, Request, Response } from 'express';
import { httpRequestDuration, httpRequestsTotal } from '../lib/metrics';

// Counts every API request and times it. The `route` label is the route PATTERN
// (e.g. /api/auth/sessions/:id), never the real URL: no IDs in labels. Requests that matched no
// route are all labelled "unmatched". The health check is skipped (Docker calls it every few seconds).
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/api/health') return next();
  const stop = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const route = req.route ? `${req.baseUrl}${String(req.route.path)}` : 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    stop(labels);
  });
  next();
}
