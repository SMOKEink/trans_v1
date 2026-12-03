import { prisma } from '../../src/lib/db';
import { normalizeSearchText } from '@jotia/shared';

// Direct database helpers for the listings tests.
export const validListing = {
  title: 'Téléphone Samsung A52',
  description: 'Très bon état, avec chargeur.',
  price: 1500,
  negotiable: true,
  condition: 'GOOD' as const,
  categoryKey: 'phones',
  cityKey: 'casablanca',
};

export async function makeListing(
  sellerId: string,
  overrides: Partial<{
    title: string;
    price: number;
    status: 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'REMOVED';
    createdAt: Date;
  }> = {},
) {
  const title = overrides.title ?? 'Old bike';
  return prisma.listing.create({
    data: {
      sellerId,
      title,
      description: 'A description',
      price: overrides.price ?? 100,
      negotiable: false,
      condition: 'GOOD',
      categoryKey: 'sports',
      cityKey: 'rabat',
      status: overrides.status ?? 'AVAILABLE',
      searchText: normalizeSearchText(`${title} A description`),
      ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
    },
  });
}

export const makeConversation = (listingId: string, buyerId: string) =>
  prisma.conversation.create({ data: { listingId, buyerId } });

export const makeFavorite = (userId: string, listingId: string) =>
  prisma.favorite.create({ data: { userId, listingId } });

// Sorted pair, as the friends feature stores it.
export async function makeFriends(a: string, b: string) {
  const [low, high] = a < b ? [a, b] : [b, a];
  return prisma.friendship.create({
    data: { userLowId: low, userHighId: high, requesterId: a, status: 'ACCEPTED' },
  });
}
