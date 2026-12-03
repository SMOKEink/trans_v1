import bcrypt from 'bcrypt';
import type {
  ChangeEmailInput,
  ChangePasswordInput,
  CurrentUserDto,
  Language,
  LoginInput,
  SessionDto,
  SignupInput,
} from '@jotia/shared';
import { Prisma, type User } from '../../generated/prisma/client';
import { config } from '../../lib/config';
import { randomToken, sha256 } from '../../lib/crypto';
import { prisma } from '../../lib/db';
import { AppError, notFound, tooManyRequests, unauthenticated } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { closeSessionConnections } from '../../lib/socket';
import { transaction } from '../../lib/transaction';
import { createSession } from '../../lib/sessions';
import { describeBrowser, toCurrentUserDto } from './dto';
import { countFailedLogin, countSignup } from '../../lib/metrics';
import { startPendingTwoFactor } from '../two-factor/service';
import { loginAccount, loginIp, loginPairFailures, reauthFailures } from './limits';

// Business rules of accounts (design A3). No HTTP here: routes.ts only reads the request and calls us.

// bcrypt cost 12 = about 250 ms per hash: slow on purpose, so guessing passwords is expensive.
// Tests use cost 4 (the factories' hash is cost 4 too) to stay fast.
export const BCRYPT_COST = config.NODE_ENV === 'test' ? 4 : 12;

export interface RequestContext {
  ip: string;
  userAgent: string | undefined;
}

export interface LoggedIn {
  user: CurrentUserDto;
  token: string; // goes in the cookie
  expiresAt: Date;
}

// A real bcrypt hash of a random value nobody knows: comparing against it costs the same time as
// comparing against a real password, so "unknown email" and "wrong password" answer equally fast.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= bcrypt.hash(randomToken(), BCRYPT_COST);
  return dummyHash;
}

const userAgentOf = (ctx: RequestContext) => ctx.userAgent?.slice(0, 200);

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// ---------- signup ----------

export async function signup(input: SignupInput, ctx: RequestContext): Promise<LoggedIn> {
  // Friendly check first (both fields reported at once)…
  const [emailOwner, usernameOwner] = await Promise.all([
    prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { username: input.username }, select: { id: true } }),
  ]);
  throwIfTaken(Boolean(emailOwner), Boolean(usernameOwner));

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST); // outside any transaction

  let user;
  try {
    user = await prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        passwordHash,
        authProvider: 'EMAIL',
        language: input.language,
      },
    });
  } catch (error) {
    // …and the database's unique constraints are the real guard against two simultaneous signups.
    if (!isUniqueViolation(error)) throw error;
    const [emailNow, usernameNow] = await Promise.all([
      prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
      prisma.user.findUnique({ where: { username: input.username }, select: { id: true } }),
    ]);
    throwIfTaken(Boolean(emailNow), Boolean(usernameNow));
    throw error;
  }

  countSignup();
  // Signup logs in. No NEW_LOGIN notification: this first login is the account creation itself.
  const { token, session } = await createSession(user.id, { userAgent: userAgentOf(ctx) });
  return { user: toCurrentUserDto(user), token, expiresAt: session.expiresAt };
}

function throwIfTaken(emailTaken: boolean, usernameTaken: boolean) {
  if (!emailTaken && !usernameTaken) return;
  const fields: Record<string, string> = {};
  if (emailTaken) fields.email = 'EMAIL_TAKEN';
  if (usernameTaken) fields.username = 'USERNAME_TAKEN';
  throw new AppError(409, emailTaken ? 'EMAIL_TAKEN' : 'USERNAME_TAKEN', 'Already used', fields);
}

// ---------- login ----------

// Password was right but the account has 2FA: only a pending session (cookie), no user yet.
export interface PendingTwoFactor {
  twoFactorRequired: true;
  token: string;
  expiresAt: Date;
}

export async function login(
  input: LoginInput,
  ctx: RequestContext,
): Promise<LoggedIn | PendingTwoFactor> {
  // Rate limits (design A3). Order: cheap checks first, before any bcrypt work.
  const pairKey = `${input.email}|${ctx.ip}`;
  const ipWait = loginIp.hit(ctx.ip);
  if (ipWait > 0) throw tooManyRequests(ipWait);
  const accountWait = loginAccount.hit(input.email);
  if (accountWait > 0) throw tooManyRequests(accountWait);
  const pairWait = loginPairFailures.isBlocked(pairKey);
  if (pairWait > 0) throw tooManyRequests(pairWait);

  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Always ONE bcrypt comparison, whatever is wrong (unknown email, 42 account, deleted account).
  const hashToCompare = user?.passwordHash ?? (await getDummyHash());
  const passwordOk = await bcrypt.compare(input.password, hashToCompare);

  if (!user || !user.passwordHash || user.deletedAt || !passwordOk) {
    countFailedLogin();
    loginPairFailures.hit(pairKey); // only FAILURES count against the (account + IP) pair
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password incorrect');
  }
  if (user.bannedAt) {
    throw new AppError(403, 'ACCOUNT_BANNED', 'Account banned', undefined, undefined, {
      reason: user.banReason ?? '',
    });
  }
  loginPairFailures.reset(pairKey);

  return finishLogin(user, ctx);
}

// The last step of EVERY login once the person is proven (password here, 42 in oauth42/service.ts):
// 2FA account → only a pending session; otherwise a brand-new session (no fixation) + NEW_LOGIN alert.
// `isNewAccount`: the very first login of a 42 account is its creation, so no alert (like signup).
export async function finishLogin(
  user: User,
  ctx: RequestContext,
  options: { isNewAccount?: boolean } = {},
): Promise<LoggedIn | PendingTwoFactor> {
  // 2FA account: the first factor alone is not a login. A pending session (5 minutes) waits for the
  // code; NEW_LOGIN is sent only when the code is accepted (two-factor/service.ts).
  if (user.twoFactorEnabledAt) {
    return { twoFactorRequired: true, ...(await startPendingTwoFactor(user.id, ctx)) };
  }

  // New token at every login (no session fixation).
  const { token, session } = await createSession(user.id, { userAgent: userAgentOf(ctx) });

  if (!options.isNewAccount) {
    await transaction(async (tx, afterCommit) => {
      await notify(tx, afterCommit, {
        userIds: [user.id],
        type: 'NEW_LOGIN',
        data: { userAgent: userAgentOf(ctx) },
      });
    });
  }

  return { user: toCurrentUserDto(user), token, expiresAt: session.expiresAt };
}

// ---------- me / language ----------

export async function getMe(userId: string): Promise<CurrentUserDto> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthenticated();
  return toCurrentUserDto(user);
}

export async function changeLanguage(userId: string, language: Language) {
  const user = await prisma.user.update({ where: { id: userId }, data: { language } });
  return toCurrentUserDto(user);
}

// ---------- sessions ----------

export async function listSessions(userId: string, currentSessionId: string) {
  const rows = await prisma.session.findMany({
    where: { userId, twoFactorPending: false, expiresAt: { gt: new Date() } },
    orderBy: { lastActiveAt: 'desc' },
  });
  return rows.map((row): SessionDto => ({
    id: row.id,
    browser: describeBrowser(row.userAgent),
    lastActiveAt: row.lastActiveAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    current: row.id === currentSessionId,
  }));
}

// Someone else's session (or an unknown id) gives the same answer: 404.
export async function endSession(userId: string, sessionId: string) {
  const { count } = await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  if (count === 0) throw notFound();
  closeSessionConnections(sessionId);
}

export async function endOtherSessions(userId: string, currentSessionId: string) {
  const others = await prisma.session.findMany({
    where: { userId, id: { not: currentSessionId } },
    select: { id: true },
  });
  const ids = others.map((row) => row.id);
  await prisma.session.deleteMany({ where: { id: { in: ids }, userId } });
  ids.forEach(closeSessionConnections);
}

// ---------- re-confirmation (password + email change) ----------

// Loads the account and checks "current password". Wrong password → 400 WRONG_PASSWORD on the field.
async function confirmPassword(userId: string, currentPassword: string) {
  const wait = reauthFailures.isBlocked(userId);
  if (wait > 0) throw tooManyRequests(wait);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthenticated();
  if (user.authProvider !== 'EMAIL' || !user.passwordHash) {
    throw new AppError(403, 'NOT_AN_EMAIL_ACCOUNT', 'Only email accounts have a password');
  }
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    reauthFailures.hit(userId);
    throw new AppError(400, 'WRONG_PASSWORD', 'Wrong password', {
      currentPassword: 'WRONG_PASSWORD',
    });
  }
  reauthFailures.reset(userId);
  return user;
}

// All OTHER sessions are deleted, the current one gets a new token (same row, so its live
// connections stay open). The caller sets the new cookie.
export async function changePassword(
  userId: string,
  currentSessionId: string,
  input: ChangePasswordInput,
): Promise<{ token: string; expiresAt: Date }> {
  await confirmPassword(userId, input.currentPassword);
  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_COST); // outside the transaction
  const token = randomToken();

  const expiresAt = await transaction(async (tx, afterCommit) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    const others = await tx.session.findMany({
      where: { userId, id: { not: currentSessionId } },
      select: { id: true },
    });
    const otherIds = others.map((row) => row.id);
    await tx.session.deleteMany({ where: { id: { in: otherIds } } });
    const current = await tx.session.update({
      where: { id: currentSessionId },
      data: { tokenHash: sha256(token) },
    });
    afterCommit(() => otherIds.forEach(closeSessionConnections));
    return current.expiresAt;
  });
  return { token, expiresAt };
}

export async function changeEmail(userId: string, input: ChangeEmailInput) {
  const user = await confirmPassword(userId, input.currentPassword);
  if (user.email === input.email) return toCurrentUserDto(user);

  const emailTaken = new AppError(409, 'EMAIL_TAKEN', 'Already used', { email: 'EMAIL_TAKEN' });
  const owner = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (owner) throw emailTaken;
  try {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { email: input.email },
    });
    return toCurrentUserDto(updated);
  } catch (error) {
    if (isUniqueViolation(error)) throw emailTaken; // someone took it in the meantime
    throw error;
  }
}
