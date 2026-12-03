import type { ProfileRatingDto, RatingDto } from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping functions: database rows → what the API sends (never the raw row: no raterId/sellerId).

export function toRatingDto(row: {
  id: string;
  stars: number;
  comment: string | null;
  createdAt: Date;
}): RatingDto {
  return {
    id: row.id,
    stars: row.stars,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toProfileRatingDto(
  row: Parameters<typeof toRatingDto>[0] & {
    rater: { id: string; username: string; avatarPath: string | null; deletedAt: Date | null };
    listing: { id: string; title: string; status: string };
  },
): ProfileRatingDto {
  const deleted = row.rater.deletedAt !== null;
  return {
    ...toRatingDto(row),
    // A deleted (anonymized) rater has no name and no picture; the rating itself stays.
    rater: {
      id: row.rater.id,
      username: deleted ? '' : row.rater.username,
      avatarUrl: deleted ? null : publicFileUrl(row.rater.avatarPath),
      deleted,
    },
    listing: {
      id: row.listing.id,
      title: row.listing.title,
      // Same rule as the public pages: only available / reserved listings can be opened by anybody.
      visible: ['AVAILABLE', 'RESERVED'].includes(row.listing.status),
    },
  };
}
