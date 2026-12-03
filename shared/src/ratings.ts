import { z } from './zod';
import { paginationSchema } from './pagination';

// Seller ratings (F16): 1–5 stars + an optional comment, given once per sold listing by the
// recorded buyer. Strict schemas: unknown fields are refused.

export const RATING_COMMENT_MAX = 500;

// POST /api/listings/:id/rating. An empty comment (after trimming) means "no comment" (null).
export const createRatingSchema = z.strictObject({
  stars: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(RATING_COMMENT_MAX)
    .optional()
    .transform((value) => (value ? value : null)),
});
export type CreateRatingInput = z.infer<typeof createRatingSchema>;

// GET /api/users/:username/ratings?page=
export const listRatingsQuerySchema = paginationSchema;

export interface RatingDto {
  id: string;
  stars: number;
  comment: string | null;
  createdAt: string;
}

// A rating as shown on the seller's public profile.
export interface ProfileRatingDto extends RatingDto {
  rater: { id: string; username: string; avatarUrl: string | null; deleted: boolean };
  // `visible` = the listing page is public (available / reserved); a sold listing is not.
  listing: { id: string; title: string; visible: boolean };
}
