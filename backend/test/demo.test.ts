import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CATEGORY_KEYS, LISTING_STATUSES } from '@jotia/shared';
import { prisma } from '../src/lib/db';
import { storedFilePath } from '../src/lib/files';
import { canSendMessage } from '../src/modules/chat/can-send';
import { searchListings } from '../src/modules/listings/service';
import { assertEmptyDatabase, buildDemo, DemoNotEmptyError } from '../prisma/demo/build';
import { ACCOUNTS } from '../prisma/demo/accounts';
import { createUser } from './helpers/factories';

// The demo loader is built THROUGH the services; here we run it once on an empty database (only a
// super admin, like after a fresh start) and check what it produced.

let summary: Awaited<ReturnType<typeof buildDemo>>;

beforeAll(async () => {
  process.env.DEMO_PHOTOS_DIR = '/nonexistent-demo-photos'; // no real photos: generated placeholders
  await createUser({ role: 'SUPER_ADMIN', username: 'root_demo' });
  summary = await buildDemo();
}, 120_000);

const search = (q: string) =>
  searchListings({ q, page: 1, pageSize: 50, sort: 'newest' }).then((page) =>
    page.items.map((item) => item.title),
  );

describe('demo dataset', () => {
  it('creates the accounts with their roles, a banned and an anonymized user', async () => {
    expect(summary.counts.users).toBeGreaterThanOrEqual(8);
    const roles = await prisma.user.groupBy({ by: ['role'], _count: true });
    const names = roles.map((r) => r.role);
    expect(names).toEqual(expect.arrayContaining(['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN']));
    const banned = await prisma.user.findMany({ where: { bannedAt: { not: null } } });
    expect(banned.map((u) => u.username)).toEqual(['rachid_promo']);
    expect(banned[0]!.banReason).toBeTruthy();
    const deleted = await prisma.user.findMany({ where: { deletedAt: { not: null } } });
    expect(deleted).toHaveLength(1);
    expect(deleted[0]!.username.startsWith('deleted-')).toBe(true);
    expect(deleted[0]!.email).toBeNull();
    // Everybody else can log in with the documented account (a bcrypt hash exists).
    const live = await prisma.user.count({
      where: { deletedAt: null, passwordHash: { not: null } },
    });
    expect(live).toBe(ACCOUNTS.length - 1 + 1); // demo accounts - deleted + the super admin
  });

  it('creates ~40 listings: every status, every category, all conditions, many cities', async () => {
    const listings = await prisma.listing.findMany();
    expect(listings.length).toBeGreaterThanOrEqual(38);
    expect(listings.length).toBeLessThanOrEqual(45);
    for (const status of LISTING_STATUSES) {
      expect(
        listings.some((l) => l.status === status),
        status,
      ).toBe(true);
    }
    expect(new Set(listings.map((l) => l.categoryKey))).toEqual(new Set(CATEGORY_KEYS));
    expect(new Set(listings.map((l) => l.condition)).size).toBe(5);
    expect(new Set(listings.map((l) => l.cityKey)).size).toBeGreaterThanOrEqual(12);
    expect(listings.some((l) => l.negotiable)).toBe(true);
    expect(listings.some((l) => !l.negotiable)).toBe(true);
    const removed = listings.filter((l) => l.status === 'REMOVED');
    expect(removed.filter((l) => l.removedReason).length).toBe(2); // by the moderator, with a reason
  });

  it('has a sold listing with a rating, one unrated, one rating from the deleted user', async () => {
    const ratings = await prisma.rating.findMany({ include: { listing: true, rater: true } });
    expect(ratings.length).toBeGreaterThanOrEqual(3);
    for (const rating of ratings) {
      expect(rating.listing.status).toBe('SOLD');
      expect(rating.listing.buyerId).toBe(rating.raterId);
    }
    expect(ratings.some((r) => r.rater.deletedAt !== null)).toBe(true);
    const unrated = await prisma.listing.count({
      where: { status: 'SOLD', buyerId: { not: null }, rating: null },
    });
    expect(unrated).toBeGreaterThanOrEqual(1);
  });

  it('has 2 open reports, a resolved one and audit entries', async () => {
    expect(await prisma.report.count({ where: { status: 'OPEN' } })).toBe(2);
    expect(await prisma.report.count({ where: { status: 'RESOLVED' } })).toBeGreaterThanOrEqual(1);
    const actions = (await prisma.auditLog.findMany()).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(['ROLE_CHANGED', 'USER_BANNED', 'LISTING_REMOVED']),
    );
  });

  it('has friendships (accepted + pending), one block and favorites', async () => {
    expect(await prisma.friendship.count({ where: { status: 'ACCEPTED' } })).toBeGreaterThanOrEqual(
      4,
    );
    expect(await prisma.friendship.count({ where: { status: 'PENDING' } })).toBe(2);
    expect(await prisma.block.count()).toBe(1);
    expect(await prisma.favorite.count()).toBeGreaterThan(5);
  });

  it('notifies the people who favorited a listing whose price changed', async () => {
    const laptop = await prisma.listing.findFirstOrThrow({
      where: { title: { contains: 'Dell XPS' } },
    });
    expect(laptop.price).toBe(7900);
    const favoriters = await prisma.favorite.findMany({ where: { listingId: laptop.id } });
    expect(favoriters.length).toBeGreaterThanOrEqual(2);
    for (const { userId } of favoriters) {
      const notification = await prisma.notification.findFirst({
        where: { userId, type: 'LISTING_PRICE_CHANGED', groupKey: `listing:${laptop.id}` },
      });
      expect(notification).not.toBeNull();
    }
    expect(await prisma.notification.count()).toBeGreaterThan(30);
  });

  it('has conversations with a photo, a PDF (files on disk), unread messages and read-only chats', async () => {
    expect(summary.counts.conversations).toBeGreaterThanOrEqual(10);
    const attachments = await prisma.attachment.findMany();
    expect(attachments.some((a) => a.mimeType === 'application/pdf')).toBe(true);
    expect(attachments.some((a) => a.mimeType === 'image/webp')).toBe(true);
    for (const attachment of attachments.filter((a) => a.deletedAt === null)) {
      expect(existsSync(storedFilePath('private', attachment.storagePath))).toBe(true);
    }
    const photos = await prisma.listingPhoto.findMany();
    expect(photos.length).toBeGreaterThan(30);
    for (const photo of photos.slice(0, 10)) {
      expect(existsSync(storedFilePath('public', photo.path))).toBe(true);
    }

    // Read-only reasons: removed listing, deleted user.
    const reasons = new Set<string>();
    for (const conversation of await prisma.conversation.findMany({ include: { members: true } })) {
      const verdict = await canSendMessage(conversation.id, conversation.buyerId);
      if (!verdict.canSend && verdict.reason) reasons.add(verdict.reason);
    }
    expect(reasons).toContain('LISTING_REMOVED');
    expect(reasons).toContain('OTHER_USER_DELETED');

    // Some conversations still wait to be read (unread message notification).
    const unread = await prisma.notification.count({
      where: { type: 'NEW_MESSAGES', readAt: null },
    });
    expect(unread).toBeGreaterThanOrEqual(2);
  });

  it('finds listings through search normalization (accents, Arabic letter variants, short vowels)', async () => {
    expect(await search('telephone')).toContain('Téléphone Samsung Galaxy A54 5G');
    expect(await search('اريكه')).toContain('أريكة 3 أماكن بحالة جيدة'); // أ → ا, ة → ه
    expect(await search('كتاب')).toContain('كِتَابُ الأمير — مجموعة روايات عربية'); // short vowels
    expect(await search('caftan')).toHaveLength(1);
  });

  it('spreads dates over the last weeks and keeps their order', async () => {
    const now = Date.now();
    const oldest = await prisma.listing.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    const newest = await prisma.listing.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    const days = (date: Date) => (now - date.getTime()) / 86_400_000;
    expect(days(oldest.createdAt)).toBeGreaterThan(20);
    expect(days(oldest.createdAt)).toBeLessThan(30);
    expect(days(newest.createdAt)).toBeLessThan(6);
    expect(newest.createdAt.getTime()).toBeLessThan(now);

    // A message is never older than its conversation; a sale never older than its listing.
    const messages = await prisma.message.findMany({ include: { conversation: true } });
    for (const message of messages) {
      expect(message.createdAt.getTime()).toBeGreaterThanOrEqual(
        message.conversation.createdAt.getTime(),
      );
      expect(message.createdAt.getTime()).toBeLessThanOrEqual(
        message.conversation.lastMessageAt.getTime(),
      );
    }
    const sold = await prisma.listing.findMany({
      where: { status: 'SOLD' },
      include: { rating: true },
    });
    for (const listing of sold) {
      expect(listing.soldAt!.getTime()).toBeGreaterThanOrEqual(listing.createdAt.getTime());
      if (listing.rating) {
        expect(listing.rating.createdAt.getTime()).toBeGreaterThanOrEqual(
          listing.soldAt!.getTime(),
        );
      }
    }
    const removed = await prisma.listing.findMany({ where: { status: 'REMOVED' } });
    for (const listing of removed) {
      expect(listing.removedAt!.getTime()).toBeGreaterThanOrEqual(listing.createdAt.getTime());
    }
  });

  it('refuses to run twice (the database is no longer empty)', async () => {
    await expect(assertEmptyDatabase()).rejects.toThrow(DemoNotEmptyError);
    await expect(buildDemo()).rejects.toThrow(/empty database/);
  });
});
