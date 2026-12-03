import type { CurrentUserDto, Language } from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping function: database row → what the API sends (never the raw row: no passwordHash, no 2FA secret).
export function toCurrentUserDto(user: {
  id: string;
  username: string;
  email: string | null;
  authProvider: 'EMAIL' | 'FORTY_TWO';
  role: CurrentUserDto['role'];
  language: Language;
  bio: string;
  avatarPath: string | null;
  twoFactorEnabledAt: Date | null;
  createdAt: Date;
}): CurrentUserDto {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    authProvider: user.authProvider,
    role: user.role,
    language: user.language,
    bio: user.bio,
    avatarUrl: publicFileUrl(user.avatarPath),
    twoFactorEnabled: user.twoFactorEnabledAt !== null,
    createdAt: user.createdAt.toISOString(),
  };
}

// Tiny hand-written user-agent reader (no library, design "deliberately left out"):
// "Chrome on Linux". Order matters: Edge and Opera also say "Chrome", Chrome also says "Safari".
export function describeBrowser(userAgent: string | null | undefined): string {
  if (!userAgent) return 'Unknown';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\/|Opera/.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : null;
  // Android and iPhone user agents also contain "Linux" / "Mac OS X": test them first.
  const os = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(userAgent)
          ? 'macOS'
          : /Linux|X11/.test(userAgent)
            ? 'Linux'
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? 'Unknown';
}
