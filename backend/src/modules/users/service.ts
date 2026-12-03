import type { CurrentUserDto, PublicProfileDto, UpdateProfileInput } from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';
import { AppError, notFound, unauthenticated } from '../../lib/errors';
import { deletePublicFile, keepFilesUnlessFails, processAvatar } from '../../lib/files';
import { transaction } from '../../lib/transaction';
import { toCurrentUserDto } from '../auth/dto';
import { listSellerListings } from '../listings/service';
import { ratingSummary } from '../ratings/service';
import { toPublicProfileDto } from './dto';

// Business rules of profiles (design A3 "Profiles & staff"). No HTTP here.

const usernameTaken = () =>
  new AppError(409, 'USERNAME_TAKEN', 'Already used', { username: 'USERNAME_TAKEN' });

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// ---------- edit my profile ----------

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<CurrentUserDto> {
  if (input.username !== undefined) {
    // Friendly check first…
    const owner = await prisma.user.findUnique({
      where: { username: input.username },
      select: { id: true },
    });
    if (owner && owner.id !== userId) throw usernameTaken();
  }
  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: { username: input.username, bio: input.bio },
    });
    return toCurrentUserDto(user);
  } catch (error) {
    // …and the unique constraint is the real guard when two people pick the same new name together.
    if (isUniqueViolation(error)) throw usernameTaken();
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw unauthenticated(); // the account vanished under a valid session
    }
    throw error;
  }
}

// ---------- avatar ----------

// Order (design §2): the file is checked, re-encoded and written WITHOUT a transaction; then a
// short transaction swaps the path; if that fails the new file is deleted; the OLD file is deleted
// only after the database points to the new one.
export async function setAvatar(userId: string, file: Buffer): Promise<CurrentUserDto> {
  const stored = await processAvatar(file);
  const { user, oldPath } = await keepFilesUnlessFails('public', [stored], () =>
    transaction(async (tx) => {
      const before = await tx.user.findUnique({
        where: { id: userId },
        select: { avatarPath: true },
      });
      if (!before) throw unauthenticated();
      const updated = await tx.user.update({
        where: { id: userId },
        data: { avatarPath: stored.path },
      });
      return { user: updated, oldPath: before.avatarPath };
    }),
  );
  await deletePublicFile(oldPath); // never throws
  return toCurrentUserDto(user);
}

// Back to the default avatar: row first, then the file.
export async function removeAvatar(userId: string): Promise<CurrentUserDto> {
  const { user, oldPath } = await transaction(async (tx) => {
    const before = await tx.user.findUnique({
      where: { id: userId },
      select: { avatarPath: true },
    });
    if (!before) throw unauthenticated();
    const updated = await tx.user.update({ where: { id: userId }, data: { avatarPath: null } });
    return { user: updated, oldPath: before.avatarPath };
  });
  await deletePublicFile(oldPath);
  return toCurrentUserDto(user);
}

// ---------- public profile ----------

// Deleted (anonymized) and banned accounts do not exist for the public: same 404 as an unknown name.
export async function getPublicProfile(username: string): Promise<PublicProfileDto> {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || user.deletedAt || user.bannedAt) throw notFound();
  const [listings, rating] = await Promise.all([
    listSellerListings(user.id),
    ratingSummary(user.id),
  ]);
  return toPublicProfileDto(user, listings, rating);
}
