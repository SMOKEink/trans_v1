import type { ListingCardDto, PublicProfileDto } from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping function: database row → the PUBLIC profile. Whitelist of fields: no email, no role, no
// ban data, no online status. (The user's own view is toCurrentUserDto in the auth module.)
export function toPublicProfileDto(
  user: {
    id: string;
    username: string;
    avatarPath: string | null;
    bio: string;
    createdAt: Date;
  },
  listings: ListingCardDto[],
  rating: PublicProfileDto['rating'],
): PublicProfileDto {
  return {
    id: user.id,
    username: user.username,
    avatarUrl: publicFileUrl(user.avatarPath),
    bio: user.bio,
    memberSince: user.createdAt.toISOString(),
    rating, // average (1 decimal) + count, from the ratings module
    listings, // the seller's visible listings (listings module)
  };
}
