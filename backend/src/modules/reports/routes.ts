import { Router } from 'express';
import { createReportSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { RateLimiter, rateLimit } from '../../lib/rate-limit';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only. POST /api/reports (any logged-in user).
// Rate limit: 10 reports per 10 minutes per user (hard-coded: it is a spam guard, not a setting).
export const reportLimiter = new RateLimiter(10, 10 * 60_000);

export const reportsRouter = Router();
reportsRouter.use(requireUser);

reportsRouter.post(
  '/',
  rateLimit(reportLimiter, (req) => req.user?.id ?? req.ip ?? 'unknown'),
  async (req, res) => {
    const input = validate(createReportSchema, req.body);
    res.status(201).json(await service.createReport(currentUser(req).id, input));
  },
);
