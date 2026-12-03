import {
  normalizeSearchText,
  LIMITS,
  type BuyerCandidateDto,
  type CreateListingInput,
  type ListListingsQuery,
  type ListingCardDto,
  type ListingDetailDto,
  type ListingPhotoDto,
  type MyListingsQuery,
  type Page,
  type Pagination,
  ROLES,
  type Role,
  type UpdateListingInput,
} from '@jotia/shared';
import type { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';
import { audit } from '../../lib/audit';
import { AppError, forbidden, notFound } from '../../lib/errors';
import {
  deletePublicFile,
  keepFilesUnlessFails,
  processListingPhoto,
  type StoredFile,
} from '../../lib/files';
import { countListingPublished } from '../../lib/metrics';
import { notify } from '../../lib/notify';
import { canActOn } from '../../lib/rank';
import { transaction, type Tx } from '../../lib/transaction';
import { searchOrder, searchWhere } from './search';
import { ratingStateFor } from '../ratings/service';
import { toBuyerCandidateDto, toListingCardDto, toListingDetailDto, toPhotoDto } from './dto';
import { ACTIVE_STATUSES, visibleListings } from './visible';

// Business rules of listings (design 02 §9). No HTTP here: the website routes use these functions
// now, the public API (F06) uses the same ones later. Every function takes plain input
// (an `actorId`, validated data) and returns DTOs.
//
// State machine:   AVAILABLE ⇄ RESERVED
//                  AVAILABLE / RESERVED → SOLD      (final, seller)
//                  AVAILABLE / RESERVED → REMOVED   (final, seller; F14: moderators from any state)
// Every change is a CONDITIONAL UPDATE: "set X where the status is still Y". 0 rows changed means
// someone else got there first → we look again to answer 404 (not yours) or 409 (state changed).

const photoOrder = [
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ListingPhotoOrderByWithRelationInput[];
const newestFirst = [
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.ListingOrderByWithRelationInput[];

const cardInclude = {
  photos: { orderBy: photoOrder, take: 1, select: { id: true, path: true, thumbPath: true } },
} satisfies Prisma.ListingInclude;

const detailInclude = {
  photos: { orderBy: photoOrder, select: { id: true, path: true, thumbPath: true } },
  seller: { select: { id: true, username: true, avatarPath: true, createdAt: true } },
} satisfies Prisma.ListingInclude;

const invalidState = () => new AppError(409, 'INVALID_LISTING_STATE', 'Wrong state');
const notEditable = () => new AppError(409, 'LISTING_NOT_EDITABLE', 'Not editable');

async function pageOfListings(
  where: Prisma.ListingWhereInput,
  { page, pageSize }: Pagination,
  orderBy: Prisma.ListingOrderByWithRelationInput[] = newestFirst,
): Promise<Page<ListingCardDto>> {
  const [rows, total] = await Promise.all([
    prisma.listing.findMany({
      where,
      include: cardInclude,
      orderBy, // every order ends with `id`: pages never repeat or skip a listing
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.listing.count({ where }),
  ]);
  return { items: rows.map(toListingCardDto), page, pageSize, total };
}

// ---------- who is watching a listing ----------

// People to tell when a listing changes: those who favorited it + those who chatted about it
// (the buyer side of its conversations). The seller is never in the list; the person who caused
// the change is removed by notify() (actorId). F09 (chat) creates the Conversation rows this reads.
export async function listingWatcherIds(tx: Tx, listingId: string): Promise<string[]> {
  const [favorites, conversations] = await Promise.all([
    tx.favorite.findMany({ where: { listingId }, select: { userId: true } }),
    tx.conversation.findMany({ where: { listingId }, select: { buyerId: true } }),
  ]);
  return [...new Set([...favorites.map((f) => f.userId), ...conversations.map((c) => c.buyerId)])];
}

// ---------- create / read / update ----------

export async function createListing(
  sellerId: string,
  input: CreateListingInput,
): Promise<ListingDetailDto> {
  const id = await transaction(async (tx, afterCommit) => {
    const listing = await tx.listing.create({
      data: {
        ...input,
        sellerId,
        searchText: normalizeSearchText(`${input.title} ${input.description}`),
      },
      select: { id: true, title: true },
    });
    // The seller's friends (accepted friendships, either side of the sorted pair).
    const friendships = await tx.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ userLowId: sellerId }, { userHighId: sellerId }] },
      select: { userLowId: true, userHighId: true },
    });
    const friendIds = friendships.map((f) =>
      f.userLowId === sellerId ? f.userHighId : f.userLowId,
    );
    await notify(tx, afterCommit, {
      userIds: friendIds,
      type: 'LISTING_CREATED',
      data: { listingId: listing.id, listingTitle: listing.title },
      actorId: sellerId,
    });
    afterCommit(() => countListingPublished());
    return listing.id;
  });
  return getListing(id, sellerId);
}

// The public page of a listing. Visible ones are for everybody; the OWNER also sees their own
// listing in any state (read-only once SOLD / REMOVED). Anything else: 404, never 403.
export async function getListing(id: string, viewerId: string | null): Promise<ListingDetailDto> {
  const row = await prisma.listing.findFirst({
    where: {
      id,
      OR: [
        visibleListings,
        // The owner sees their listing in any state; the recorded BUYER keeps seeing the sold
        // listing (to rate the seller). Nobody else does.
        ...(viewerId
          ? [{ sellerId: viewerId }, { buyerId: viewerId, status: 'SOLD' as const }]
          : []),
      ],
    },
    include: detailInclude,
  });
  if (!row) throw notFound();
  const [favoriteCount, favorite, rating] = await Promise.all([
    prisma.favorite.count({ where: { listingId: id } }),
    viewerId
      ? prisma.favorite.findUnique({
          where: { userId_listingId: { userId: viewerId, listingId: id } },
        })
      : null,
    ratingStateFor(row, viewerId),
  ]);
  return toListingDetailDto(row, {
    ...rating,
    favoriteCount,
    isFavorite: favorite !== null,
    isOwner: row.sellerId === viewerId,
  });
}

export async function updateListing(
  id: string,
  actorId: string,
  input: UpdateListingInput,
): Promise<ListingDetailDto> {
  await transaction(async (tx, afterCommit) => {
    const before = await tx.listing.findUnique({
      where: { id },
      select: { sellerId: true, price: true },
    });
    if (!before || before.sellerId !== actorId) throw notFound();

    // Conditional update: only while AVAILABLE / RESERVED.
    const { count } = await tx.listing.updateMany({
      where: { id, sellerId: actorId, status: { in: [...ACTIVE_STATUSES] } },
      data: input,
    });
    if (count === 0) throw notEditable();

    // The row is now locked by us until the commit, so this read is the freshest one: the search
    // text is computed from the real title + description even if two edits ran together.
    const fresh = await tx.listing.findUniqueOrThrow({
      where: { id },
      select: { title: true, description: true, price: true },
    });
    await tx.listing.update({
      where: { id },
      data: { searchText: normalizeSearchText(`${fresh.title} ${fresh.description}`) },
    });

    if (input.price !== undefined && input.price !== before.price) {
      await notify(tx, afterCommit, {
        userIds: await listingWatcherIds(tx, id),
        type: 'LISTING_PRICE_CHANGED',
        data: {
          listingId: id,
          listingTitle: fresh.title,
          oldPrice: before.price,
          newPrice: input.price,
        },
        actorId,
        groupKey: `listing:${id}`,
      });
    }
  });
  return getListing(id, actorId);
}

// ---------- lists ----------

// The public list and the search: filters, text and sort come from search.ts (design 02 §3).
export async function searchListings(query: ListListingsQuery): Promise<Page<ListingCardDto>> {
  return pageOfListings(searchWhere(query), query, searchOrder(query.sort));
}

// A seller's visible listings (public profile).
export async function listSellerListings(sellerId: string, limit = 24): Promise<ListingCardDto[]> {
  const rows = await prisma.listing.findMany({
    where: { ...visibleListings, sellerId },
    include: cardInclude,
    orderBy: newestFirst,
    take: limit,
  });
  return rows.map(toListingCardDto);
}

// My listings, any state (SOLD and REMOVED are shown read-only).
export async function listMyListings(
  sellerId: string,
  query: MyListingsQuery,
): Promise<Page<ListingCardDto>> {
  return pageOfListings({ sellerId, ...(query.status ? { status: query.status } : {}) }, query);
}

// ---------- favorites ----------

// Idempotent: favoriting twice is fine. Only visible listings, never your own.
export async function addFavorite(userId: string, listingId: string): Promise<void> {
  const listing = await prisma.listing.findFirst({
    where: { id: listingId, ...visibleListings },
    select: { sellerId: true },
  });
  if (!listing) throw notFound();
  if (listing.sellerId === userId) {
    throw new AppError(400, 'CANNOT_FAVORITE_OWN', 'Own listing');
  }
  // (A removal in the same millisecond may leave one favorite: harmless, /me/favorites only lists
  // visible listings. Documented in design §9.)
  await prisma.favorite.createMany({ data: [{ userId, listingId }], skipDuplicates: true });
}

export async function removeFavorite(userId: string, listingId: string): Promise<void> {
  await prisma.favorite.deleteMany({ where: { userId, listingId } });
}

export async function listFavorites(
  userId: string,
  { page, pageSize }: Pagination,
): Promise<Page<ListingCardDto>> {
  const where = { userId, listing: visibleListings } satisfies Prisma.FavoriteWhereInput;
  const [rows, total] = await Promise.all([
    prisma.favorite.findMany({
      where,
      include: { listing: { include: cardInclude } },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.favorite.count({ where }),
  ]);
  return { items: rows.map((row) => toListingCardDto(row.listing)), page, pageSize, total };
}

// ---------- state changes (conditional updates) ----------

// "Set `data` where the listing is mine AND still in one of the `from` states."
// 0 rows → look again: not mine / not found → 404; mine but in another state → 409.
async function changeStatus(
  tx: Tx,
  id: string,
  actorId: string,
  from: readonly ('AVAILABLE' | 'RESERVED')[],
  data: Prisma.ListingUncheckedUpdateManyInput,
): Promise<{ title: string }> {
  const { count } = await tx.listing.updateMany({
    where: { id, sellerId: actorId, status: { in: [...from] } },
    data,
  });
  if (count === 0) {
    const row = await tx.listing.findUnique({ where: { id }, select: { sellerId: true } });
    if (!row || row.sellerId !== actorId) throw notFound();
    throw invalidState();
  }
  return tx.listing.findUniqueOrThrow({ where: { id }, select: { title: true } });
}

export async function reserveListing(id: string, actorId: string): Promise<ListingDetailDto> {
  await transaction(async (tx, afterCommit) => {
    const { title } = await changeStatus(tx, id, actorId, ['AVAILABLE'], { status: 'RESERVED' });
    await notify(tx, afterCommit, {
      userIds: await listingWatcherIds(tx, id),
      type: 'LISTING_RESERVED',
      data: { listingId: id, listingTitle: title },
      actorId,
      groupKey: `listing:${id}`,
    });
  });
  return getListing(id, actorId);
}

export async function makeListingAvailable(id: string, actorId: string): Promise<ListingDetailDto> {
  await transaction(async (tx, afterCommit) => {
    const { title } = await changeStatus(tx, id, actorId, ['RESERVED'], { status: 'AVAILABLE' });
    await notify(tx, afterCommit, {
      userIds: await listingWatcherIds(tx, id),
      type: 'LISTING_AVAILABLE_AGAIN',
      data: { listingId: id, listingTitle: title },
      actorId,
      groupKey: `listing:${id}`,
    });
  });
  return getListing(id, actorId);
}

// Sold: final. `buyerId` = someone who chatted about this listing, or null = "sold outside jotia".
export async function sellListing(
  id: string,
  actorId: string,
  buyerId: string | null,
): Promise<ListingDetailDto> {
  await transaction(async (tx, afterCommit) => {
    // Permission first (not mine → 404), then the buyer, then the conditional update.
    const listing = await tx.listing.findUnique({ where: { id }, select: { sellerId: true } });
    if (!listing || listing.sellerId !== actorId) throw notFound();
    if (buyerId !== null) {
      const conversation = await tx.conversation.findUnique({
        where: { listingId_buyerId: { listingId: id, buyerId } },
        select: { buyer: { select: { deletedAt: true } } },
      });
      if (!conversation || conversation.buyer.deletedAt) {
        throw new AppError(400, 'INVALID_BUYER', 'Invalid buyer', { buyerId: 'INVALID_BUYER' });
      }
    }

    const { title } = await changeStatus(tx, id, actorId, ACTIVE_STATUSES, {
      status: 'SOLD',
      buyerId,
      soldAt: new Date(),
    });

    const watchers = await listingWatcherIds(tx, id);
    await notify(tx, afterCommit, {
      userIds: watchers.filter((userId) => userId !== buyerId),
      type: 'LISTING_SOLD',
      data: { listingId: id, listingTitle: title },
      actorId,
      groupKey: `listing:${id}`,
    });
    if (buyerId) {
      await notify(tx, afterCommit, {
        userIds: [buyerId],
        type: 'LISTING_SOLD_TO_YOU',
        data: { listingId: id, listingTitle: title },
        actorId,
        groupKey: `listing:${id}`,
      });
    }
  });
  return getListing(id, actorId);
}

// People the seller can choose as the buyer: those who chatted about this listing.
export async function listBuyerCandidates(
  id: string,
  actorId: string,
): Promise<BuyerCandidateDto[]> {
  const listing = await prisma.listing.findUnique({ where: { id }, select: { sellerId: true } });
  if (!listing || listing.sellerId !== actorId) throw notFound();
  const conversations = await prisma.conversation.findMany({
    where: { listingId: id, buyer: { deletedAt: null } },
    select: { buyer: { select: { id: true, username: true, avatarPath: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return conversations.map((c) => toBuyerCandidateDto(c.buyer));
}

// ---------- removal ----------

// Removes a listing for good (final). ONE transaction, in this order:
//   1. conditional update → REMOVED
//   2. notifications for favoriters + chatters (they must exist BEFORE the favorites are deleted,
//      because the favorites are how we know who to tell)
//   3. delete the favorites and the photo rows
// AFTER the commit: delete the photo files (row first, then file; a leftover file is only logged).
// This is the SELLER path. The moderator path (any state incl. SOLD, a reason, the rank rule on the
// seller, LISTING_REMOVED_BY_MODERATOR) is removeListingAsModerator below (F14).
export async function removeListing(input: {
  listingId: string;
  actor: { id: string; role: Role };
  reason?: string;
}): Promise<void> {
  const { listingId, actor } = input;
  const photos = await transaction(async (tx, afterCommit) => {
    return removeListingInTransaction(tx, afterCommit, listingId, actor.id);
  });
  await deletePhotoFiles(photos);
}

// ---------- removal by a moderator (F14) ----------

// Staff removal: any state (AVAILABLE, RESERVED, even SOLD), a reason is required, the rating of a
// sold listing stays. The rank rule applies to the SELLER (acting on content = acting on its owner):
// a moderator cannot remove a moderator's or an admin's listing, an admin can remove a moderator's.
// The rank condition is inside the conditional update, so a role change at the same moment cannot
// slip through. 404 unknown, 403 rank too low, 409 already REMOVED.
// `inTransaction` lets the moderation module do its own database work (resolve reports) in the SAME
// transaction. Photo files are deleted after the commit.
export async function removeListingAsModerator(input: {
  listingId: string;
  actor: { id: string; role: Role };
  reason: string;
  inTransaction?: (tx: Tx, afterCommit: (cb: () => void | Promise<void>) => void) => Promise<void>;
}): Promise<void> {
  const { listingId, actor, reason } = input;
  const photos = await transaction(async (tx, afterCommit) => {
    const below = ROLES.filter((role) => canActOn(actor.role, role));
    const { count } = await tx.listing.updateMany({
      where: { id: listingId, status: { not: 'REMOVED' }, seller: { role: { in: below } } },
      data: {
        status: 'REMOVED',
        removedAt: new Date(),
        removedById: actor.id,
        removedReason: reason,
      },
    });
    if (count === 0) {
      const row = await tx.listing.findUnique({
        where: { id: listingId },
        select: { status: true, seller: { select: { role: true } } },
      });
      if (!row) throw notFound();
      if (!canActOn(actor.role, row.seller.role)) throw forbidden();
      throw invalidState();
    }
    const listing = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      select: { title: true, sellerId: true },
    });
    const data = { listingId, listingTitle: listing.title };
    // The seller hears the reason; favoriters and chatters hear the plain removal.
    await notify(tx, afterCommit, {
      userIds: [listing.sellerId],
      type: 'LISTING_REMOVED_BY_MODERATOR',
      data: { ...data, reason },
      actorId: actor.id,
    });
    await notify(tx, afterCommit, {
      userIds: await listingWatcherIds(tx, listingId),
      type: 'LISTING_REMOVED',
      data,
      actorId: actor.id,
      groupKey: `listing:${listingId}`,
    });
    await audit(tx, {
      actorId: actor.id,
      action: 'LISTING_REMOVED',
      targetUserId: listing.sellerId,
      targetListingId: listingId,
      details: { reason },
    });
    await tx.favorite.deleteMany({ where: { listingId } });
    const rows = await tx.listingPhoto.findMany({
      where: { listingId },
      select: { path: true, thumbPath: true },
    });
    await tx.listingPhoto.deleteMany({ where: { listingId } });
    await input.inTransaction?.(tx, afterCommit);
    return rows;
  });
  await deletePhotoFiles(photos);
}

type PhotoFiles = { path: string; thumbPath: string }[];

// The database part of a removal, to be called INSIDE a transaction (also used when an account is
// anonymized: its active listings are removed the same way, so watchers are told and favorites go).
// Returns the photo rows that were deleted: the caller deletes their files AFTER the commit.
export async function removeListingInTransaction(
  tx: Tx,
  afterCommit: (callback: () => void | Promise<void>) => void,
  listingId: string,
  actorId: string,
): Promise<PhotoFiles> {
  const { title } = await changeStatus(tx, listingId, actorId, ACTIVE_STATUSES, {
    status: 'REMOVED',
    removedAt: new Date(),
    removedById: actorId,
  });
  await notify(tx, afterCommit, {
    userIds: await listingWatcherIds(tx, listingId),
    type: 'LISTING_REMOVED',
    data: { listingId, listingTitle: title },
    actorId,
    groupKey: `listing:${listingId}`,
  });
  await tx.favorite.deleteMany({ where: { listingId } });
  const rows = await tx.listingPhoto.findMany({
    where: { listingId },
    select: { path: true, thumbPath: true },
  });
  await tx.listingPhoto.deleteMany({ where: { listingId } });
  return rows;
}

export async function deletePhotoFiles(photos: PhotoFiles) {
  for (const photo of photos) {
    await deletePublicFile(photo.path);
    await deletePublicFile(photo.thumbPath);
  }
}

// ---------- photos ----------

// Order (design 02 §2): the picture is checked, re-encoded and written with NO transaction open;
// then a short transaction locks the listing, re-checks everything and inserts the row; if that
// fails the new files are deleted.
export async function addPhoto(
  listingId: string,
  actorId: string,
  file: Buffer,
): Promise<ListingPhotoDto> {
  // Cheap permission check before spending CPU on the picture.
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { sellerId: true },
  });
  if (!listing || listing.sellerId !== actorId) throw notFound();
  const stored = await processListingPhoto(file);
  return attachStoredPhoto(listingId, actorId, stored);
}

// The short transaction of a photo upload (also called by tests to replay a slow upload).
export async function attachStoredPhoto(
  listingId: string,
  actorId: string,
  stored: StoredFile,
): Promise<ListingPhotoDto> {
  return keepFilesUnlessFails('public', [stored], () =>
    transaction(async (tx) => {
      // FOR UPDATE: the one lock of the module. Without it, six uploads could each count "0
      // photos" and all insert. With it they queue on this row and count one after the other.
      const rows = await tx.$queryRaw<{ sellerId: string; status: string }[]>`
        SELECT "sellerId", "status"::text AS "status" FROM "Listing"
        WHERE "id" = ${listingId}::uuid FOR UPDATE`;
      const listing = rows[0];
      if (!listing || listing.sellerId !== actorId) throw notFound();
      if (!(ACTIVE_STATUSES as readonly string[]).includes(listing.status)) throw notEditable();
      const count = await tx.listingPhoto.count({ where: { listingId } });
      if (count >= LIMITS.photosPerListing)
        throw new AppError(409, 'PHOTO_LIMIT', 'Too many photos');
      const photo = await tx.listingPhoto.create({
        data: { listingId, path: stored.path, thumbPath: stored.previewPath ?? stored.path },
        select: { id: true, path: true, thumbPath: true },
      });
      return toPhotoDto(photo);
    }),
  );
}

// Row first, then the files.
export async function deletePhoto(
  listingId: string,
  actorId: string,
  photoId: string,
): Promise<void> {
  const photo = await transaction(async (tx) => {
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: { sellerId: true, status: true },
    });
    if (!listing || listing.sellerId !== actorId) throw notFound();
    if (!(ACTIVE_STATUSES as readonly string[]).includes(listing.status)) throw notEditable();
    const row = await tx.listingPhoto.findFirst({
      where: { id: photoId, listingId },
      select: { id: true, path: true, thumbPath: true },
    });
    if (!row) throw notFound();
    const { count } = await tx.listingPhoto.deleteMany({ where: { id: photoId } });
    if (count === 0) throw notFound(); // deleted by a parallel request
    return row;
  });
  await deletePublicFile(photo.path);
  await deletePublicFile(photo.thumbPath);
}
