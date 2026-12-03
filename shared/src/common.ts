import { z } from './zod';

// Small reusable schemas.

export const uuidSchema = z.uuid();

// Route parameter `:id`.
export const idParamsSchema = z.strictObject({ id: uuidSchema });

// A trimmed text with length limits (empty after trimming = too short when min ≥ 1).
export function text(min: number, max: number) {
  return z.string().trim().min(min).max(max);
}

// Limits shared by both sides.
export const LIMITS = {
  listingTitleMax: 80,
  listingDescriptionMax: 2000,
  priceMax: 10_000_000,
  photosPerListing: 5,
  apiKeysPerUser: 3,
  uploadMaxBytes: 5 * 1024 * 1024,
  messageMax: 2000,
  searchTextMax: 100,
  reasonMax: 500,
} as const;
