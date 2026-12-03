import { Router } from 'express';
import {
  handleReportSchema,
  idParamsSchema,
  moderatorRemoveSchema,
  reportsQuerySchema,
} from '@jotia/shared';
import { currentUser, requireRole } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// Moderation API, mounted under /api/mod. HTTP only: role check → validate → service → answer.
// Banning a reported user is F11's POST /api/admin/users/:id/ban (moderators may use it).
export const moderationRouter = Router();
moderationRouter.use(requireRole('MODERATOR'));

moderationRouter.get('/reports', async (req, res) => {
  const query = validate(reportsQuerySchema, req.query);
  res.json(await service.listReports(currentUser(req), query));
});

for (const [action, status] of [
  ['dismiss', 'DISMISSED'],
  ['resolve', 'RESOLVED'],
] as const) {
  moderationRouter.post(`/reports/:id/${action}`, async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const { note } = validate(handleReportSchema, req.body ?? {});
    await service.handleReport(currentUser(req), id, status, note);
    res.status(204).end();
  });
}

moderationRouter.post('/listings/:id/remove', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { reason, reportId } = validate(moderatorRemoveSchema, req.body);
  await service.removeListing(currentUser(req), id, reason, reportId);
  res.status(204).end();
});
