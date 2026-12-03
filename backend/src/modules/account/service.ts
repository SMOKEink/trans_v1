import bcrypt from 'bcrypt';
import type { DeleteAccountInput } from '@jotia/shared';
import { anonymizeUser } from '../../lib/anonymize';
import { prisma } from '../../lib/db';
import {
  AppError,
  badRequest,
  forbidden,
  tooManyRequests,
  unauthenticated,
} from '../../lib/errors';
import { transaction } from '../../lib/transaction';
import { reauthFailures } from '../auth/limits';
import { verifyTwoFactorCode } from '../two-factor/service';

// Self-service account deletion (design A3 "Re-confirmation of sensitive actions").
// Email account → its password. 42 account → type its username (+ a 2FA code if 2FA is on).
// The wiping itself is lib/anonymize.ts, the same function the admin "delete user" action uses.
export async function deleteOwnAccount(userId: string, input: DeleteAccountInput): Promise<void> {
  const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
  if (!user) throw unauthenticated();

  // Super admins are the team's accounts: not removable through the app (the rank rule says the
  // same about everybody else's attempts).
  if (user.role === 'SUPER_ADMIN') {
    throw new AppError(403, 'CANNOT_DELETE_SUPER_ADMIN', 'Super admins cannot delete themselves');
  }

  if (user.authProvider === 'EMAIL') {
    const wait = reauthFailures.isBlocked(userId);
    if (wait > 0) throw tooManyRequests(wait);
    if (!input.password) throw badRequest('VALIDATION_FAILED', { password: 'REQUIRED' });
    if (!user.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
      reauthFailures.hit(userId);
      throw new AppError(400, 'WRONG_PASSWORD', 'Wrong password', { password: 'WRONG_PASSWORD' });
    }
    reauthFailures.reset(userId);
  } else {
    if (!input.confirmUsername) {
      throw badRequest('VALIDATION_FAILED', { confirmUsername: 'REQUIRED' });
    }
    if (input.confirmUsername.toLowerCase() !== user.username) {
      throw new AppError(400, 'WRONG_CONFIRMATION', 'Wrong confirmation', {
        confirmUsername: 'WRONG_CONFIRMATION',
      });
    }
    // With 2FA on, a current code (or an unused backup code) is also required (design A3).
    if (user.twoFactorEnabledAt) {
      if (!input.twoFactorCode) {
        throw new AppError(400, 'TWO_FACTOR_REQUIRED', 'Two-factor code required', {
          twoFactorCode: 'REQUIRED',
        });
      }
      if (!(await verifyTwoFactorCode(userId, input.twoFactorCode))) {
        throw new AppError(400, 'INVALID_TWO_FACTOR_CODE', 'Wrong code', {
          twoFactorCode: 'INVALID_TWO_FACTOR_CODE',
        });
      }
    }
  }

  const done = await transaction((tx, afterCommit) => anonymizeUser(tx, afterCommit, userId));
  if (!done) throw forbidden(); // deleted by someone else a moment ago
}
