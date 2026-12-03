import { Router } from 'express';
import { updateProfileSchema, usernameParamsSchema } from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { requireFile, singleUpload, uploadRateLimit } from '../../lib/upload';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only: read the request, validate, call service.ts, send the answer.
export const usersRouter = Router();

usersRouter.patch('/me', requireUser, async (req, res) => {
  const input = validate(updateProfileSchema, req.body);
  res.json(await service.updateProfile(currentUser(req).id, input));
});

// Order matters: logged in → upload limit (before reading the body) → multipart → handler.
usersRouter.put(
  '/me/avatar',
  requireUser,
  uploadRateLimit,
  singleUpload('avatar'),
  async (req, res) => {
    const file = requireFile(req, 'avatar');
    res.json(await service.setAvatar(currentUser(req).id, file));
  },
);

usersRouter.delete('/me/avatar', requireUser, async (req, res) => {
  res.json(await service.removeAvatar(currentUser(req).id));
});

// Public: guests may look at a profile. Declared last: the "/me" routes above never reach it.
usersRouter.get('/:username', async (req, res) => {
  const { username } = validate(usernameParamsSchema, req.params);
  res.json(await service.getPublicProfile(username));
});
