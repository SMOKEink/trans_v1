import type {
  BuyerCandidateDto,
  ListingCardDto,
  ListingDetailDto,
  ListingPhotoDto,
  RatingDto,
} from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping functions: database rows → what the API sends. Whitelists of fields (never the raw row:
// no buyerId, no removal data, no searchText).

interface PhotoRow {
  id: string;
  path: string;
  thumbPath: string;
}

interface CardRow {
  id: string;
  title: string;
  price: number;
  negotiable: boolean;
  condition: ListingCardDto['condition'];
  status: ListingCardDto['status'];
  categoryKey: string;
  cityKey: string;
  createdAt: Date;
  photos: PhotoRow[]; // already ordered, the first one is the cover
}

export function toListingCardDto(row: CardRow): ListingCardDto {
  return {
    id: row.id,
    title: row.title,
    price: row.price,
    negotiable: row.negotiable,
    condition: row.condition,
    status: row.status,
    categoryKey: row.categoryKey,
    cityKey: row.cityKey,
    thumbUrl: publicFileUrl(row.photos[0]?.thumbPath),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toPhotoDto(photo: PhotoRow): ListingPhotoDto {
  return {
    id: photo.id,
    url: publicFileUrl(photo.path) ?? '',
    thumbUrl: publicFileUrl(photo.thumbPath) ?? '',
  };
}

interface DetailRow extends CardRow {
  description: string;
  updatedAt: Date;
  seller: { id: string; username: string; avatarPath: string | null; createdAt: Date };
}

export function toListingDetailDto(
  row: DetailRow,
  viewer: {
    favoriteCount: number;
    isFavorite: boolean;
    isOwner: boolean;
    canRate: boolean;
    myRating: RatingDto | null;
  },
): ListingDetailDto {
  return {
    ...toListingCardDto(row),
    description: row.description,
    photos: row.photos.map(toPhotoDto),
    seller: {
      id: row.seller.id,
      username: row.seller.username,
      avatarUrl: publicFileUrl(row.seller.avatarPath),
      memberSince: row.seller.createdAt.toISOString(),
    },
    favoriteCount: viewer.favoriteCount,
    isFavorite: viewer.isFavorite,
    isOwner: viewer.isOwner,
    canRate: viewer.canRate,
    myRating: viewer.myRating,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toBuyerCandidateDto(user: {
  id: string;
  username: string;
  avatarPath: string | null;
}): BuyerCandidateDto {
  return { id: user.id, username: user.username, avatarUrl: publicFileUrl(user.avatarPath) };
}
