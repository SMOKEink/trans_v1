import { Router } from 'express';
import {
  CATEGORY_KEYS,
  CITY_KEYS,
  LISTING_CONDITIONS,
  createListingSchema,
  idParamsSchema,
  listListingsQuerySchema,
  myListingsQuerySchema,
  photoParamsSchema,
} from '@jotia/shared';
import { notFound } from '../../lib/errors';
import { requireFile, singleUpload, uploadLimiter } from '../../lib/upload';
import { rateLimit } from '../../lib/rate-limit';
import { validate } from '../../lib/validate';
import * as listings from '../listings/service';
import { apiKeyRateLimit, apiUser, requireApiKey } from './auth';
import { docsRouter } from './docs';

// The public API, mounted under /api/public (BEFORE the cookie session middleware: cookies are
// never read here). It is a thin HTTP layer: validate with the SAME schemas as the website, call
// the SAME functions of listings/service.ts, send the SAME DTOs. No business rule lives in this file.
export const publicApiRouter = Router();

// Documentation: public, no key needed (the Swagger page asks for one only for "Try it out").
publicApiRouter.use(docsRouter);

const v1 = Router();
publicApiRouter.use('/v1', v1);

// Everything below needs a key; answers (errors included) are never cached.
v1.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
v1.use(requireApiKey);
v1.use(apiKeyRateLimit);

// ---------- read ----------

v1.get('/listings', async (req, res) => {
  const query = validate(listListingsQuerySchema, req.query);
  res.json(await listings.searchListings(query));
});

// Same rule as the website: visible listings for everybody, plus the key owner's own listing in any state.
v1.get('/listings/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await listings.getListing(id, apiUser(req).id));
});

// The fixed lists (keys only: names are translated by the clients).
v1.get('/categories', (_req, res) => {
  res.json({
    categories: CATEGORY_KEYS,
    cities: CITY_KEYS,
    conditions: LISTING_CONDITIONS,
  });
});

v1.get('/me/listings', async (req, res) => {
  const query = validate(myListingsQuerySchema, req.query);
  res.json(await listings.listMyListings(apiUser(req).id, query));
});

// ---------- write (the key owner's own listings only) ----------

v1.post('/listings', async (req, res) => {
  const input = validate(createListingSchema, req.body);
  res.status(201).json(await listings.createListing(apiUser(req).id, input));
});

// PUT = full replacement: the body has every field of a new listing (same schema as POST).
// The website uses PATCH (only the changed fields); both call listings.updateListing.
v1.put('/listings/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const input = validate(createListingSchema, req.body);
  res.json(await listings.updateListing(id, apiUser(req).id, input));
});

v1.delete('/listings/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await listings.removeListing({ listingId: id, actor: apiUser(req) });
  res.status(204).end();
});

// Upload limit per key (shared counter with the website's uploads, keyed differently).
const uploadPerKey = rateLimit(uploadLimiter, (req) => `api-key:${req.apiKeyId}`);

v1.post('/listings/:id/photos', uploadPerKey, singleUpload('photo'), async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const file = requireFile(req, 'photo');
  res.status(201).json(await listings.addPhoto(id, apiUser(req).id, file));
});

v1.delete('/listings/:id/photos/:photoId', async (req, res) => {
  const { id, photoId } = validate(photoParamsSchema, req.params);
  await listings.deletePhoto(id, apiUser(req).id, photoId);
  res.status(204).end();
});

// Anything else under /v1: JSON 404 (still after the key check, so unknown URLs do not leak anything).
v1.use((_req, _res, next) => next(notFound()));
