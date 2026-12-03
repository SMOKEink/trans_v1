import QRCode from 'qrcode';
import { randomInt } from 'node:crypto';
import {
  BACKUP_CODE_ALPHABET,
  BACKUP_CODE_COUNT,
  BACKUP_CODE_LENGTH,
  TWO_FACTOR_MAX_ATTEMPTS,
  TWO_FACTOR_PENDING_MINUTES,
  type BackupCodesDto,
  type CodeOrBackupInput,
  type Role,
  type TwoFactorSetupDto,
  type TwoFactorStatusDto,
} from '@jotia/shared';
import { sha256 } from '../../lib/crypto';
import { prisma } from '../../lib/db';
import { AppError, conflict, notFound, tooManyRequests, unauthenticated } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { audit } from '../../lib/audit';
import { canActOn } from '../../lib/rank';
import { decryptSecret, encryptSecret } from '../../lib/secret-box';
import { createSession } from '../../lib/sessions';
import { transaction, type Tx } from '../../lib/transaction';
import * as totp from '../../lib/totp';
import { toCurrentUserDto } from '../auth/dto';
import type { LoggedIn, RequestContext } from '../auth/service';
import { twoFactorFailures } from './limits';

// Business rules of two-factor authentication (design 03 A3 → 2FA). No HTTP here.
// The TOTP maths is in lib/totp.ts, the encryption in lib/secret-box.ts, both written by hand.

const wrongCode = (details?: Record<string, string>) =>
  new AppError(400, 'INVALID_TWO_FACTOR_CODE', 'Wrong code', undefined, undefined, details);
const cancelled = () => new AppError(401, 'TWO_FACTOR_CANCELLED', 'Login again');

// ---------- backup codes ----------

// "ab3d-ef5g" typed by a human → "AB3DEF5G" (the form we hash).
const normalizeBackupCode = (text: string) => text.replace(/[\s-]/g, '').toUpperCase();
const hashBackupCode = (code: string) => sha256(normalizeBackupCode(code));

// randomInt is unbiased (a plain `random % 31` would favour some letters).
function newBackupCode() {
  let code = '';
  for (let i = 0; i < BACKUP_CODE_LENGTH; i++) {
    code += BACKUP_CODE_ALPHABET[randomInt(BACKUP_CODE_ALPHABET.length)];
  }
  return code;
}

// Replaces ALL codes of the user (used codes too) by 10 new ones; returns the clear codes.
// Only the SHA-256 hashes reach the database: a leaked database does not leak usable codes.
async function replaceBackupCodes(tx: Tx, userId: string): Promise<string[]> {
  const codes = Array.from({ length: BACKUP_CODE_COUNT }, newBackupCode);
  await tx.backupCode.deleteMany({ where: { userId } });
  await tx.backupCode.createMany({
    data: codes.map((code) => ({ userId, codeHash: hashBackupCode(code) })),
    skipDuplicates: true,
  });
  return codes;
}

// ---------- checking a code (shared by login, disable, regenerate, self-delete) ----------

// TOTP code: valid only if its time step is NEWER than the last accepted one. The "newer" test and
// the save are ONE conditional UPDATE: if two requests carry the same code at the same instant,
// the database lets exactly one of them change the row (the other finds 0 rows) → replay refused.
async function acceptTotp(userId: string, encryptedSecret: string, code: string) {
  const secret = decryptSecret(encryptedSecret);
  if (!secret) return false; // tampered or unreadable: just "invalid", never a 500
  const step = totp.verify(secret, code);
  if (step === null) return false;
  const { count } = await prisma.user.updateMany({
    where: { id: userId, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
    data: { twoFactorLastStep: step },
  });
  return count === 1;
}

// Backup code: single use, same trick (the row is changed only if usedAt is still empty).
async function acceptBackupCode(userId: string, typed: string) {
  const normalized = normalizeBackupCode(typed);
  if (normalized.length !== BACKUP_CODE_LENGTH) return false;
  const { count } = await prisma.backupCode.updateMany({
    where: { userId, codeHash: sha256(normalized), usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}

async function checkSecondFactor(userId: string, input: CodeOrBackupInput): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorSecret: true, twoFactorEnabledAt: true },
  });
  if (!user?.twoFactorEnabledAt || !user.twoFactorSecret) return false;
  if (input.code !== undefined) return acceptTotp(userId, user.twoFactorSecret, input.code);
  return acceptBackupCode(userId, input.backupCode ?? '');
}

// Same, with the per-user limit of wrong codes (5 per minute → 429).
async function checkWithLimit(userId: string, input: CodeOrBackupInput): Promise<boolean> {
  const wait = twoFactorFailures.isBlocked(userId);
  if (wait > 0) throw tooManyRequests(wait);
  const ok = await checkSecondFactor(userId, input);
  if (!ok) twoFactorFailures.hit(userId);
  return ok;
}

// For other features that need "the current 2FA code" (e.g. deleting an account).
// Accepts a TOTP code (6 digits) or an unused backup code, and CONSUMES it (step recorded / backup
// code used). Returns false for a wrong code; throws 429 after 5 wrong codes in a minute.
export async function verifyTwoFactorCode(userId: string, code: string): Promise<boolean> {
  const input: CodeOrBackupInput = /^\d{6}$/.test(code) ? { code } : { backupCode: code };
  return checkWithLimit(userId, input);
}

// ---------- login: pending session ----------

// After the password (or a 42 login) succeeded for an account with 2FA: a session that is NOT a login.
// It only allows POST /api/auth/two-factor. It lives 5 minutes.
export async function startPendingTwoFactor(userId: string, ctx: RequestContext) {
  const { token, session } = await createSession(userId, {
    userAgent: ctx.userAgent?.slice(0, 200),
    twoFactorPending: true,
  });
  const expiresAt = new Date(session.createdAt.getTime() + TWO_FACTOR_PENDING_MINUTES * 60_000);
  await prisma.session.update({ where: { id: session.id }, data: { expiresAt } });
  return { token, expiresAt };
}

// Second step of the login. Success → a brand-new session token (the pending one is deleted:
// no session fixation) and the NEW_LOGIN alert that was held back.
export async function completeTwoFactor(
  pendingSessionId: string,
  input: CodeOrBackupInput,
  ctx: RequestContext,
): Promise<LoggedIn> {
  const pending = await prisma.session.findFirst({
    where: { id: pendingSessionId, twoFactorPending: true },
    include: { user: true },
  });
  if (!pending) throw unauthenticated();
  const userId = pending.userId;
  const cancel = async () => {
    await prisma.session.deleteMany({ where: { id: pending.id } });
    return cancelled();
  };

  const tooOld = Date.now() - pending.createdAt.getTime() > TWO_FACTOR_PENDING_MINUTES * 60_000;
  if (tooOld || !pending.user.twoFactorEnabledAt) throw await cancel();

  // Count the attempt BEFORE checking it (conditional update: parallel guesses cannot pass 5).
  const { count } = await prisma.session.updateMany({
    where: { id: pending.id, failedTwoFactorAttempts: { lt: TWO_FACTOR_MAX_ATTEMPTS } },
    data: { failedTwoFactorAttempts: { increment: 1 } },
  });
  if (count === 0) throw await cancel();

  if (!(await checkWithLimit(userId, input))) {
    const row = await prisma.session.findUnique({
      where: { id: pending.id },
      select: { failedTwoFactorAttempts: true },
    });
    const used = row?.failedTwoFactorAttempts ?? TWO_FACTOR_MAX_ATTEMPTS;
    if (used >= TWO_FACTOR_MAX_ATTEMPTS) throw await cancel();
    throw wrongCode({ attemptsLeft: String(TWO_FACTOR_MAX_ATTEMPTS - used) });
  }

  twoFactorFailures.reset(userId);
  const { token, session } = await createSession(userId, {
    userAgent: ctx.userAgent?.slice(0, 200),
  });
  await prisma.session.deleteMany({ where: { id: pending.id } });
  await transaction(async (tx, afterCommit) => {
    await notify(tx, afterCommit, {
      userIds: [userId],
      type: 'NEW_LOGIN',
      data: { userAgent: ctx.userAgent?.slice(0, 200) },
    });
  });
  return { user: toCurrentUserDto(pending.user), token, expiresAt: session.expiresAt };
}

// ---------- setup / enable / status ----------

export async function setupTwoFactor(userId: string): Promise<TwoFactorSetupDto> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthenticated();
  if (user.twoFactorEnabledAt) throw conflict('TWO_FACTOR_ALREADY_ENABLED');

  const secret = totp.generateSecret();
  const otpauthUrl = totp.otpauthUrl(secret, user.username);
  const svg = await QRCode.toString(otpauthUrl, { type: 'svg', margin: 1 });
  // A new secret replaces an abandoned one (setup started, never confirmed).
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorSecret: encryptSecret(secret) },
  });
  return {
    otpauthUrl,
    secret,
    qrDataUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  };
}

export async function enableTwoFactor(userId: string, code: string): Promise<BackupCodesDto> {
  const wait = twoFactorFailures.isBlocked(userId);
  if (wait > 0) throw tooManyRequests(wait);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthenticated();
  if (user.twoFactorEnabledAt) throw conflict('TWO_FACTOR_ALREADY_ENABLED');
  if (!user.twoFactorSecret) throw conflict('TWO_FACTOR_NOT_ENABLED'); // setup never started

  const secret = decryptSecret(user.twoFactorSecret);
  const step = secret ? totp.verify(secret, code) : null;
  if (step === null) {
    twoFactorFailures.hit(userId);
    throw wrongCode();
  }

  return transaction(async (tx, afterCommit) => {
    // Conditional: two simultaneous "enable" requests → only one activates.
    const { count } = await tx.user.updateMany({
      where: { id: userId, twoFactorEnabledAt: null },
      data: { twoFactorEnabledAt: new Date(), twoFactorLastStep: step },
    });
    if (count === 0) throw conflict('TWO_FACTOR_ALREADY_ENABLED');
    const backupCodes = await replaceBackupCodes(tx, userId);
    await notify(tx, afterCommit, { userIds: [userId], type: 'TWO_FACTOR_ENABLED', data: {} });
    return { backupCodes };
  });
}

export async function getStatus(userId: string): Promise<TwoFactorStatusDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabledAt: true },
  });
  if (!user) throw unauthenticated();
  const backupCodesLeft = user.twoFactorEnabledAt
    ? await prisma.backupCode.count({ where: { userId, usedAt: null } })
    : 0;
  return {
    enabled: user.twoFactorEnabledAt !== null,
    enabledAt: user.twoFactorEnabledAt?.toISOString() ?? null,
    backupCodesLeft,
  };
}

// ---------- disable / regenerate / admin reset ----------

async function requireEnabled(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabledAt: true },
  });
  if (!user) throw unauthenticated();
  if (!user.twoFactorEnabledAt) throw conflict('TWO_FACTOR_NOT_ENABLED');
}

// Erases everything 2FA of a user (secret, step, codes). Called inside a transaction.
async function wipeTwoFactor(tx: Tx, userId: string) {
  await tx.user.update({
    where: { id: userId },
    data: { twoFactorSecret: null, twoFactorEnabledAt: null, twoFactorLastStep: null },
  });
  await tx.backupCode.deleteMany({ where: { userId } });
}

export async function disableTwoFactor(userId: string, input: CodeOrBackupInput) {
  await requireEnabled(userId);
  if (!(await checkWithLimit(userId, input))) throw wrongCode();
  await transaction(async (tx, afterCommit) => {
    await wipeTwoFactor(tx, userId);
    await notify(tx, afterCommit, { userIds: [userId], type: 'TWO_FACTOR_DISABLED', data: {} });
  });
}

export async function regenerateBackupCodes(userId: string, code: string): Promise<BackupCodesDto> {
  await requireEnabled(userId);
  if (!(await checkWithLimit(userId, { code }))) throw wrongCode();
  const backupCodes = await transaction((tx) => replaceBackupCodes(tx, userId));
  return { backupCodes };
}

export async function resetTwoFactorByAdmin(actor: { id: string; role: Role }, targetId: string) {
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true, role: true, twoFactorSecret: true, deletedAt: true },
  });
  if (!target || target.deletedAt) throw notFound();
  if (!canActOn(actor.role, target.role)) throw new AppError(403, 'FORBIDDEN', 'Not allowed');
  if (!target.twoFactorSecret) throw conflict('TWO_FACTOR_NOT_ENABLED');

  await transaction(async (tx, afterCommit) => {
    await wipeTwoFactor(tx, target.id);
    await notify(tx, afterCommit, {
      userIds: [target.id],
      type: 'TWO_FACTOR_RESET_BY_ADMIN',
      data: {},
      actorId: actor.id,
    });
    await audit(tx, { actorId: actor.id, action: 'TWO_FACTOR_RESET', targetUserId: target.id });
  });
}
