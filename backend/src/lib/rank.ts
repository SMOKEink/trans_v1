import type { Role } from '@jotia/shared';
import { roleRank } from '../middleware/auth';

// THE permission rule of jotia (product design, "Roles & permissions"):
// SUPER_ADMIN (4) > ADMIN (3) > MODERATOR (2) > USER (1).
// 1. You can only act on people STRICTLY below you (acting on content = acting on its owner).
// 2. You can only give roles strictly below your own.
// So nobody can act on a super admin through the app, and nobody can act on an equal.

export function canActOn(actorRole: Role, targetRole: Role): boolean {
  return roleRank(actorRole) > roleRank(targetRole);
}

export function canGrantRole(actorRole: Role, role: Role): boolean {
  return roleRank(role) < roleRank(actorRole);
}
