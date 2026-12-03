import { Router } from 'express';
import { idParamsSchema, paginationSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only: validate, call the service, answer. Everything here is the caller's own data.
export const notificationsRouter = Router();
notificationsRouter.use(requireUser);

notificationsRouter.get('/', async (req, res) => {
  const query = validate(paginationSchema, req.query);
  res.json(await service.listNotifications(currentUser(req).id, query));
});

// Declared before the "/:id" routes so these words are not taken for ids.
notificationsRouter.get('/unread-count', async (req, res) => {
  res.json({ count: await service.unreadCount(currentUser(req).id) });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await service.markAllRead(currentUser(req).id);
  res.status(204).end();
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.markRead(currentUser(req).id, id);
  res.status(204).end();
});

notificationsRouter.delete('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.deleteNotification(currentUser(req).id, id);
  res.status(204).end();
});
