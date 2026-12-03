import { Router } from 'express';
import { createApiKeySchema, idParamsSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// Website side of API keys (cookie session). Mounted under /api/api-keys.
// HTTP only: validate, call service.ts, answer.
export const apiKeysRouter = Router();

apiKeysRouter.use(requireUser);

apiKeysRouter.get('/', async (req, res) => {
  res.json({ items: await service.listApiKeys(currentUser(req).id) });
});

apiKeysRouter.post('/', async (req, res) => {
  const { name } = validate(createApiKeySchema, req.body);
  // The secret is in this answer only: never cache it.
  res.set('Cache-Control', 'no-store');
  res.status(201).json(await service.createApiKey(currentUser(req).id, name));
});

apiKeysRouter.delete('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.revokeApiKey(currentUser(req).id, id);
  res.status(204).end();
});
