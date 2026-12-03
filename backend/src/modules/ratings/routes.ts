import { Router } from 'express';
import {
  createRatingSchema,
  idParamsSchema,
  listRatingsQuerySchema,
  usernameParamsSchema,
} from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only. Two small routers, mounted in routes.ts BEFORE the listings / users routers.

// POST /api/listings/:id/rating — the buyer rates the seller (logged in).
export const listingRatingRouter = Router({ mergeParams: true });
listingRatingRouter.post('/', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const input = validate(createRatingSchema, req.body);
  res.status(201).json(await service.createRating(currentUser(req).id, id, input));
});

// GET /api/users/:username/ratings?page= — public (guests too).
export const userRatingsRouter = Router({ mergeParams: true });
userRatingsRouter.get('/', async (req, res) => {
  const { username } = validate(usernameParamsSchema, req.params);
  const query = validate(listRatingsQuerySchema, req.query);
  res.json(await service.listRatings(username, query));
});
