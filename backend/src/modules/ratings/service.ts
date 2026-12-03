import type {
  CreateRatingInput,
  Page,
  Pagination,
  ProfileRatingDto,
  RatingDto,
} from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';
import { AppError, forbidden, notFound } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { transaction } from '../../lib/transaction';
import { toProfileRatingDto, toRatingDto } from './dto';

// Business rules of ratings (design 01 "Seller ratings", 02 §5/§8/§9). No HTTP here.
//
// Who may rate: ONLY the buyer recorded by the seller when marking the listing sold, once per
// listing (unique listingId). The rating is about the SALE, so it does not depend on the listing's
// CURRENT status: a moderator removing a sold listing does not take the right to rate away.
// No edit, no delete by users (keep it simple; a rating is history).

const alreadyRated = () => new AppError(409, 'ALREADY_RATED', 'Already rated');
const cannotRate = () => new AppError(409, 'CANNOT_RATE', 'Nothing to rate');

export async function createRating(
  raterId: string,
  listingId: string,
  input: CreateRatingInput,
): Promise<RatingDto> {
  try {
    return await transaction(async (tx, afterCommit) => {
      const listing = await tx.listing.findUnique({
        where: { id: listingId },
        select: {
          id: true,
          title: true,
          status: true,
          sellerId: true,
          buyerId: true,
          soldAt: true,
          seller: { select: { bannedAt: true, deletedAt: true } },
        },
      });
      // 1. Can this person even know the listing exists? (404 otherwise, like everywhere else.)
      //    Visible to: its seller, its buyer, or everybody while it is available / reserved.
      const isPublic =
        listing !== null &&
        ['AVAILABLE', 'RESERVED'].includes(listing.status) &&
        listing.seller.bannedAt === null &&
        listing.seller.deletedAt === null;
      if (!listing || !(isPublic || listing.sellerId === raterId || listing.buyerId === raterId)) {
        throw notFound();
      }
      // 2. Was it sold to somebody on jotia? ("sold outside jotia" has no buyer: nobody rates.)
      if (listing.soldAt === null || listing.buyerId === null) throw cannotRate();
      // 3. Is it you? (The seller of a sold listing lands here.)
      if (listing.buyerId !== raterId) throw forbidden('NOT_THE_BUYER');
      // 4. Friendly check; the unique index on listingId is the real guard (see the catch below).
      const existing = await tx.rating.findUnique({ where: { listingId }, select: { id: true } });
      if (existing) throw alreadyRated();

      const rating = await tx.rating.create({
        data: {
          listingId,
          raterId,
          sellerId: listing.sellerId,
          stars: input.stars,
          comment: input.comment,
        },
      });
      // A deleted seller cannot read it: no notification for an anonymized account.
      if (listing.seller.deletedAt === null) {
        await notify(tx, afterCommit, {
          userIds: [listing.sellerId],
          type: 'RATING_RECEIVED',
          data: { listingId, listingTitle: listing.title, stars: input.stars },
          actorId: raterId,
        });
      }
      return toRatingDto(rating);
    });
  } catch (error) {
    // Two requests at the same moment: the second insert breaks the unique index → 409, not 500.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw alreadyRated();
    }
    throw error;
  }
}

// What the listing page needs for ONE viewer: may they rate, and what did they already rate?
export async function ratingStateFor(
  listing: { id: string; buyerId: string | null; soldAt: Date | null },
  viewerId: string | null,
): Promise<{ canRate: boolean; myRating: RatingDto | null }> {
  if (!viewerId || listing.buyerId !== viewerId || listing.soldAt === null) {
    return { canRate: false, myRating: null };
  }
  const row = await prisma.rating.findUnique({ where: { listingId: listing.id } });
  return { canRate: row === null, myRating: row ? toRatingDto(row) : null };
}

// Average (1 decimal) and count of a seller, in ONE aggregate query. Computed on read: always right,
// no counter to keep in sync (see docs/learn/part1/ratings.md).
export async function ratingSummary(
  sellerId: string,
): Promise<{ average: number | null; count: number }> {
  const result = await prisma.rating.aggregate({
    where: { sellerId },
    _avg: { stars: true },
    _count: { _all: true },
  });
  const average = result._avg.stars;
  return {
    average: average === null ? null : Math.round(average * 10) / 10,
    count: result._count._all,
  };
}

// Public list on the profile, newest first. Same 404 as the profile for deleted / banned users.
export async function listRatings(
  username: string,
  { page, pageSize }: Pagination,
): Promise<Page<ProfileRatingDto>> {
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, deletedAt: true, bannedAt: true },
  });
  if (!user || user.deletedAt || user.bannedAt) throw notFound();
  const where = { sellerId: user.id };
  const [rows, total] = await Promise.all([
    prisma.rating.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        rater: { select: { id: true, username: true, avatarPath: true, deletedAt: true } },
        listing: { select: { id: true, title: true, status: true } },
      },
    }),
    prisma.rating.count({ where }),
  ]);
  return { items: rows.map(toProfileRatingDto), page, pageSize, total };
}
