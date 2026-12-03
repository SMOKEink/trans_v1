import type { SocialUserDto } from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping function: database row → the small user card of the friends lists (whitelist of fields).
export function toSocialUserDto(user: {
  id: string;
  username: string;
  avatarPath: string | null;
}): SocialUserDto {
  return { id: user.id, username: user.username, avatarUrl: publicFileUrl(user.avatarPath) };
}
