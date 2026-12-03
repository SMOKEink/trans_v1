import { z } from './zod';
import type { ListingCardDto } from './listings';
import { BIO_MAX, USERNAME_MAX, usernameSchema } from './rules';

// Profile edit + public profile (design A3 "Profiles & staff"). Strict: unknown fields are refused.

// PATCH /api/users/me — send only what changes; at least one field.
export const updateProfileSchema = z
  .strictObject({
    username: usernameSchema.optional(),
    bio: z.string().trim().max(BIO_MAX).optional(),
  })
  .refine((value) => value.username !== undefined || value.bio !== undefined, {
    message: 'AT_LEAST_ONE_FIELD',
  });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// Route parameter `/api/users/:username`. Lower-cased (usernames are stored in lower case) and
// limited to the characters a username can contain, so odd input is a clean 400, never a database error.
export const usernameParamsSchema = z.strictObject({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(USERNAME_MAX)
    .regex(/^[a-z0-9_.-]+$/, 'INVALID_FORMAT'),
});

// What GET /api/users/:username returns: only what anybody may see. Never the email, never the
// online status or friendship data (those come with the friends feature, in their own endpoint).
export interface PublicProfileDto {
  id: string;
  username: string;
  avatarUrl: string | null;
  bio: string;
  memberSince: string; // ISO date
  rating: { average: number | null; count: number };
  listings: ListingCardDto[]; // the seller's visible (available / reserved) listings, newest first
}
