import { Router } from 'express';
import { deleteAccountSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { clearSessionCookie } from '../../lib/sessions';
import { validate } from '../../lib/validate';
import * as service from './service';

// Mounted under /api/account. HTTP only.
export const accountRouter = Router();

// Delete my account (anonymize). All sessions are already gone: clear the cookie, answer 204.
accountRouter.delete('/', requireUser, async (req, res) => {
  const input = validate(deleteAccountSchema, req.body);
  await service.deleteOwnAccount(currentUser(req).id, input);
  clearSessionCookie(res);
  res.status(204).end();
});
