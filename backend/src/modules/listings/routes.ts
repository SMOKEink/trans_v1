import { Router } from 'express';
import {
  createListingSchema,
  idParamsSchema,
  listListingsQuerySchema,
  myListingsQuerySchema,
  paginationSchema,
  photoParamsSchema,
  sellListingSchema,
  updateListingSchema,
} from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { requireFile, singleUpload, uploadRateLimit } from '../../lib/upload';
import { validate } from '../../lib/validate';
import * as service from './service';

// HTTP only: read the request, validate, call service.ts, send the answer.
// Declared once, mounted under /api/listings (and /api/me for "my" lists, see meRouter below).
export const listingsRouter = Router();

// Public: guests may browse. F08 (search) adds its filters to this same route.
listingsRouter.get('/', async (req, res) => {
  const query = validate(listListingsQuerySchema, req.query);
  res.json(await service.searchListings(query));
});

listingsRouter.post('/', requireUser, async (req, res) => {
  const input = validate(createListingSchema, req.body);
  res.status(201).json(await service.createListing(currentUser(req).id, input));
});

// Public (guests too); the owner also sees their own listing in any state.
listingsRouter.get('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await service.getListing(id, req.user?.id ?? null));
});

listingsRouter.patch('/:id', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const input = validate(updateListingSchema, req.body);
  res.json(await service.updateListing(id, currentUser(req).id, input));
});

// DELETE = the seller removes the listing (final).
listingsRouter.delete('/:id', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.removeListing({ listingId: id, actor: currentUser(req) });
  res.status(204).end();
});

// ---------- state changes ----------

listingsRouter.post('/:id/reserve', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await service.reserveListing(id, currentUser(req).id));
});

listingsRouter.post('/:id/make-available', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await service.makeListingAvailable(id, currentUser(req).id));
});

listingsRouter.post('/:id/sell', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { buyerId } = validate(sellListingSchema, req.body);
  res.json(await service.sellListing(id, currentUser(req).id, buyerId));
});

listingsRouter.get('/:id/buyer-candidates', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json({ items: await service.listBuyerCandidates(id, currentUser(req).id) });
});

// ---------- photos ----------

// Order matters: logged in → upload limit (before reading the body) → multipart → handler.
listingsRouter.post(
  '/:id/photos',
  requireUser,
  uploadRateLimit,
  singleUpload('photo'),
  async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const file = requireFile(req, 'photo');
    res.status(201).json(await service.addPhoto(id, currentUser(req).id, file));
  },
);

listingsRouter.delete('/:id/photos/:photoId', requireUser, async (req, res) => {
  const { id, photoId } = validate(photoParamsSchema, req.params);
  await service.deletePhoto(id, currentUser(req).id, photoId);
  res.status(204).end();
});

// ---------- favorites ----------

listingsRouter.put('/:id/favorite', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.addFavorite(currentUser(req).id, id);
  res.status(204).end();
});

listingsRouter.delete('/:id/favorite', requireUser, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.removeFavorite(currentUser(req).id, id);
  res.status(204).end();
});

// ---------- /api/me/... ----------

export const meListingsRouter = Router();

meListingsRouter.get('/listings', requireUser, async (req, res) => {
  const query = validate(myListingsQuerySchema, req.query);
  res.json(await service.listMyListings(currentUser(req).id, query));
});

meListingsRouter.get('/favorites', requireUser, async (req, res) => {
  const query = validate(paginationSchema, req.query);
  res.json(await service.listFavorites(currentUser(req).id, query));
});
