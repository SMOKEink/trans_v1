import { Router } from 'express';
import { targetUserBodySchema, userIdParamsSchema, usernameParamsSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only: read the request, validate, call service.ts, send the answer.
// Everything here needs a logged-in user (guests never see friends or blocks).
export const friendsRouter = Router();
export const blocksRouter = Router();
friendsRouter.use(requireUser);
blocksRouter.use(requireUser);

const me = (req: Parameters<typeof currentUser>[0]) => currentUser(req).id;

friendsRouter.get('/', async (req, res) => {
  res.json(await service.listFriends(me(req)));
});

friendsRouter.post('/requests', async (req, res) => {
  const { userId } = validate(targetUserBodySchema, req.body);
  res.status(201).json(await service.sendRequest(me(req), userId));
});

friendsRouter.post('/requests/:userId/accept', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  await service.acceptRequest(me(req), userId);
  res.status(204).end();
});

friendsRouter.post('/requests/:userId/decline', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  await service.declineRequest(me(req), userId);
  res.status(204).end();
});

// The requester cancels their own pending request.
friendsRouter.delete('/requests/:userId', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  await service.cancelRequest(me(req), userId);
  res.status(204).end();
});

friendsRouter.get('/relation/:userId', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  res.json(await service.getRelation(me(req), userId));
});

// The friends list of a profile. Lives under /friends/of/ (not /users/:username/friends) so this
// module owns it and never collides with the users router.
friendsRouter.get('/of/:username', async (req, res) => {
  const { username } = validate(usernameParamsSchema, req.params);
  res.json(await service.listFriendsOf(me(req), username));
});

friendsRouter.delete('/:userId', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  await service.removeFriend(me(req), userId);
  res.status(204).end();
});

blocksRouter.get('/', async (req, res) => {
  res.json(await service.listBlocked(me(req)));
});

blocksRouter.post('/', async (req, res) => {
  const { userId } = validate(targetUserBodySchema, req.body);
  await service.blockUser(me(req), userId);
  res.status(201).json({ blocked: true });
});

blocksRouter.delete('/:userId', async (req, res) => {
  const { userId } = validate(userIdParamsSchema, req.params);
  await service.unblockUser(me(req), userId);
  res.status(204).end();
});
