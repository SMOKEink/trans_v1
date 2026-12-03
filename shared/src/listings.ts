import { z } from './zod';
import { CATEGORY_KEYS, CITY_KEYS, LISTING_CONDITIONS, LISTING_STATUSES } from './lists';
import { LIMITS, text } from './common';
import { paginationSchema } from './pagination';
import type { RatingDto } from './ratings';

// Listings (design 01 "Listings", 02 §9). The SAME schemas check the sell form and the server.
// Strict: unknown fields are refused (no mass assignment: a client can never set status, sellerId…).

const listingFields = {
  title: text(1, LIMITS.listingTitleMax),
  description: text(1, LIMITS.listingDescriptionMax),
  price: z.number().int().min(0).max(LIMITS.priceMax), // whole MAD
  negotiable: z.boolean(),
  condition: z.enum(LISTING_CONDITIONS),
  categoryKey: z.enum(CATEGORY_KEYS),
  cityKey: z.enum(CITY_KEYS),
};

// POST /api/listings
export const createListingSchema = z.strictObject(listingFields);
export type CreateListingInput = z.infer<typeof createListingSchema>;

// PATCH /api/listings/:id — send only what changes; at least one field.
export const updateListingSchema = z
  .strictObject({
    title: listingFields.title.optional(),
    description: listingFields.description.optional(),
    price: listingFields.price.optional(),
    negotiable: listingFields.negotiable.optional(),
    condition: listingFields.condition.optional(),
    categoryKey: listingFields.categoryKey.optional(),
    cityKey: listingFields.cityKey.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'AT_LEAST_ONE_FIELD',
  });
export type UpdateListingInput = z.infer<typeof updateListingSchema>;

// POST /api/listings/:id/sell — the buyer (someone who chatted about it) or null = "sold outside jotia".
export const sellListingSchema = z.strictObject({ buyerId: z.uuid().nullable() });
export type SellListingInput = z.infer<typeof sellListingSchema>;

// Route parameters `/api/listings/:id/photos/:photoId`.
export const photoParamsSchema = z.strictObject({ id: z.uuid(), photoId: z.uuid() });

// GET /api/listings — the public list AND the search (design 02 §3). Every parameter is optional,
// every one is validated, unknown keys are refused. Query strings are text, so we parse by hand:
// `z.coerce.number()` would accept "", arrays and "1e9", a strict digits-only check does not.
export const LISTING_SORTS = ['newest', 'price_asc', 'price_desc'] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

const priceParam = z
  .string()
  .regex(/^\d{1,8}$/, 'INVALID_FORMAT')
  .transform(Number)
  .pipe(z.number().int().min(0).max(LIMITS.priceMax));

export const listListingsQuerySchema = paginationSchema
  .extend({
    // PostgreSQL cannot store a NUL character: refuse it here, or it would become a 500.
    q: text(0, LIMITS.searchTextMax)
      .refine((value) => !value.includes('\u0000'), 'INVALID_FORMAT')
      .optional(),
    category: z.enum(CATEGORY_KEYS).optional(),
    city: z.enum(CITY_KEYS).optional(),
    condition: z.enum(LISTING_CONDITIONS).optional(),
    minPrice: priceParam.optional(),
    maxPrice: priceParam.optional(),
    sort: z.enum(LISTING_SORTS).default('newest'),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    path: ['maxPrice'],
    message: 'PRICE_RANGE',
  });
export type ListListingsQuery = z.infer<typeof listListingsQuerySchema>;

// GET /api/me/listings
export const myListingsQuerySchema = paginationSchema.extend({
  status: z.enum(LISTING_STATUSES).optional(),
});
export type MyListingsQuery = z.infer<typeof myListingsQuerySchema>;

// ---------- what the API sends (built by mapping functions, never raw rows) ----------

export interface ListingCardDto {
  id: string;
  title: string;
  price: number;
  negotiable: boolean;
  condition: (typeof LISTING_CONDITIONS)[number];
  status: (typeof LISTING_STATUSES)[number];
  categoryKey: string;
  cityKey: string;
  thumbUrl: string | null; // cover thumbnail, null = no photo
  createdAt: string;
}

export interface ListingPhotoDto {
  id: string;
  url: string;
  thumbUrl: string;
}

export interface ListingDetailDto extends ListingCardDto {
  description: string;
  photos: ListingPhotoDto[]; // upload order, first = cover
  seller: { id: string; username: string; avatarUrl: string | null; memberSince: string };
  favoriteCount: number;
  isFavorite: boolean; // false for guests
  isOwner: boolean;
  canRate: boolean; // the viewer is the recorded buyer and has not rated yet (F16)
  myRating: RatingDto | null; // the viewer's own rating of this sale (F16)
  updatedAt: string;
}

export interface BuyerCandidateDto {
  id: string;
  username: string;
  avatarUrl: string | null;
}
