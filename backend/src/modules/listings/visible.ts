import type { Prisma } from '../../generated/prisma/client';

// THE rule of what the public may see (design 02 §3). Every public read (home, search, detail,
// profile listings, favorites, the public API) puts this in its `where`. A listing that does not
// match behaves like one that does not exist (404): SOLD and REMOVED listings, and listings of
// banned or deleted sellers, vanish for everybody except their owner.
export const visibleListings = {
  status: { in: ['AVAILABLE', 'RESERVED'] },
  seller: { bannedAt: null, deletedAt: null },
} satisfies Prisma.ListingWhereInput;

// The states in which a listing can still be edited / reserved / sold / removed by its seller.
export const ACTIVE_STATUSES = ['AVAILABLE', 'RESERVED'] as const;
