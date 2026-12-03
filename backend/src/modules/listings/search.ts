import { normalizeSearchText, type ListListingsQuery, type ListingSort } from '@jotia/shared';
import type { Prisma } from '../../generated/prisma/client';
import { visibleListings } from './visible';

// Search = pure functions that turn a validated query into a Prisma `where` and `orderBy`
// (design 02 §3). No Express, no database call here: service.ts runs them, the public API (F06)
// reuses them. The route has already validated every parameter with listListingsQuerySchema.

// Splits the user's text into normalized words. "  Téléphone   SAMSUNG " → ['telephone', 'samsung'].
// Every word must be found in the listing (AND): simple and predictable.
export function searchWords(q: string | undefined): string[] {
  const normalized = normalizeSearchText(q ?? '');
  return normalized === '' ? [] : normalized.split(' ');
}

// Prisma passes `contains` to PostgreSQL as LIKE '%word%'. In LIKE, `%` means "anything" and `_`
// "any one character", so a user typing "100%" would match everything. We put a backslash
// (LIKE's escape character) in front of `\`, `%` and `_` so they are matched literally.
// (The SQL itself stays parameterized: this is about LIKE wildcards, not SQL injection.)
export function escapeLike(word: string): string {
  return word.replace(/[\\%_]/g, '\\$&');
}

export function searchWhere(query: ListListingsQuery): Prisma.ListingWhereInput {
  const price: Prisma.IntFilter = {};
  if (query.minPrice !== undefined) price.gte = query.minPrice;
  if (query.maxPrice !== undefined) price.lte = query.maxPrice;

  return {
    ...visibleListings, // always: AVAILABLE/RESERVED, never banned or deleted sellers
    ...(query.category ? { categoryKey: query.category } : {}),
    ...(query.city ? { cityKey: query.city } : {}),
    ...(query.condition ? { condition: query.condition } : {}),
    ...(Object.keys(price).length > 0 ? { price } : {}),
    // One `contains` per word, all must match. Our own column, already normalized on save.
    AND: searchWords(query.q).map((word) => ({ searchText: { contains: escapeLike(word) } })),
  };
}

// Whitelist: the client sends a NAME, never a column. Every sort ends with `id` so that two
// listings with the same price or date always come in the same order: pages never repeat or skip.
const ORDERS: Record<ListingSort, Prisma.ListingOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  price_asc: [{ price: 'asc' }, { id: 'asc' }],
  price_desc: [{ price: 'desc' }, { id: 'desc' }],
};

export const searchOrder = (sort: ListingSort) => ORDERS[sort];
