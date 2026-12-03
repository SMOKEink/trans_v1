import { Router } from 'express';
import { codeOrBackupSchema, idParamsSchema, totpOnlySchema, z } from '@jotia/shared';
import { currentUser, requireRole, requireUser } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only; the rules are in service.ts. Everything here needs a FULL session (not a pending one).
export const twoFactorRouter = Router();
twoFactorRouter.use(requireUser);

const emptyBody = z.strictObject({});

twoFactorRouter.get('/status', async (req, res) => {
  res.json(await service.getStatus(currentUser(req).id));
});

twoFactorRouter.post('/setup', async (req, res) => {
  validate(emptyBody, req.body ?? {});
  res.json(await service.setupTwoFactor(currentUser(req).id));
});

twoFactorRouter.post('/enable', async (req, res) => {
  const { code } = validate(totpOnlySchema, req.body);
  res.json(await service.enableTwoFactor(currentUser(req).id, code));
});

twoFactorRouter.post('/disable', async (req, res) => {
  const input = validate(codeOrBackupSchema, req.body);
  await service.disableTwoFactor(currentUser(req).id, input);
  res.status(204).end();
});

twoFactorRouter.post('/backup-codes', async (req, res) => {
  const { code } = validate(totpOnlySchema, req.body);
  res.json(await service.regenerateBackupCodes(currentUser(req).id, code));
});

// Mounted at /api/admin/users/:id/two-factor (see routes.ts).
export const adminTwoFactorRouter = Router({ mergeParams: true });

adminTwoFactorRouter.post('/reset', requireRole('ADMIN'), async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.resetTwoFactorByAdmin(currentUser(req), id);
  res.status(204).end();
});
