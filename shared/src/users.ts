import type { Language, Role } from './lists';

// What GET /api/auth/me returns: the logged-in user as THEY see themselves (email included —
// visible only to its owner). Never the raw database row.
export interface CurrentUserDto {
  id: string;
  username: string;
  email: string | null; // null for 42 accounts
  authProvider: 'EMAIL' | 'FORTY_TWO';
  role: Role;
  language: Language;
  bio: string;
  avatarUrl: string | null; // null → the frontend shows the default avatar
  twoFactorEnabled: boolean;
  createdAt: string;
}
