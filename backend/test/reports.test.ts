import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { makeListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { reportLimiter } from '../src/modules/reports/routes';

beforeEach(async () => {
  reportLimiter.clear();
  await resetDatabase();
});

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const report = (cookie: string | undefined, body: unknown) =>
  api(cookie)
    .post('/api/reports')
    .send(body as object);

describe('F14 POST /api/reports', () => {
  it('reports a listing: 201, row stored, REPORT_CREATED to every staff member but not users / reporter', async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const reporter = await loggedInUser();
    const mod = await createUser({ role: 'MODERATOR' });
    const admin = await createUser({ role: 'ADMIN' });
    const root = await createUser({ role: 'SUPER_ADMIN' });
    const bannedMod = await createUser({ role: 'MODERATOR' });
    await prisma.user.update({ where: { id: bannedMod.id }, data: { bannedAt: new Date() } });
    const bystander = await createUser();

    const res = await report(reporter.cookie, {
      listingId: listing.id,
      reason: 'FORBIDDEN_ITEM',
      comment: '  sells a weapon  ',
    });
    expect(res.status).toBe(201);
    const row = await prisma.report.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row).toMatchObject({
      reporterId: reporter.user.id,
      listingId: listing.id,
      targetUserId: null,
      reason: 'FORBIDDEN_ITEM',
      comment: 'sells a weapon',
      status: 'OPEN',
    });
    const notes = await prisma.notification.findMany({ where: { type: 'REPORT_CREATED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([mod.id, admin.id, root.id].sort());
    expect(notes.every((n) => (n.data as { reportId: string }).reportId === row.id)).toBe(true);
    expect(notes.some((n) => [reporter.user.id, bystander.id, seller.id].includes(n.userId))).toBe(
      false,
    );
  });

  it('a moderator reporting is not notified about their own report, other staff are', async () => {
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const modReporter = await loggedInUser({ role: 'MODERATOR' });
    const admin = await createUser({ role: 'ADMIN' });
    expect(
      (await report(modReporter.cookie, { listingId: listing.id, reason: 'SCAM' })).status,
    ).toBe(201);
    const notes = await prisma.notification.findMany({ where: { type: 'REPORT_CREATED' } });
    expect(notes.map((n) => n.userId)).toEqual([admin.id]);
  });

  it('reports a user (banned users too); RESERVED and unknown comment optional', async () => {
    const target = await createUser();
    await prisma.user.update({ where: { id: target.id }, data: { bannedAt: new Date() } });
    const reporter = await loggedInUser();
    const res = await report(reporter.cookie, { targetUserId: target.id, reason: 'OFFENSIVE' });
    expect(res.status).toBe(201);
    const row = await prisma.report.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row).toMatchObject({ targetUserId: target.id, listingId: null, comment: null });

    const reserved = await makeListing(target.id, { status: 'RESERVED' });
    // the seller is banned: the listing is hidden from the public → 404
    expect((await report(reporter.cookie, { listingId: reserved.id, reason: 'SCAM' })).status).toBe(
      404,
    );
  });

  it('exactly one target, known reason, comment limits, OTHER needs a comment → 400', async () => {
    const reporter = await loggedInUser();
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const bad: unknown[] = [
      { reason: 'SCAM' }, // no target
      { listingId: listing.id, targetUserId: seller.id, reason: 'SCAM' }, // two targets
      { listingId: listing.id, reason: 'NOPE' },
      { listingId: listing.id },
      { listingId: listing.id, reason: 'SCAM', comment: 'x'.repeat(501) },
      { listingId: listing.id, reason: 'OTHER' }, // comment required
      { listingId: listing.id, reason: 'OTHER', comment: '   ' },
      { listingId: 'not-a-uuid', reason: 'SCAM' },
      { listingId: listing.id, reason: 'SCAM', extra: 1 },
    ];
    for (const body of bad) {
      const res = await report(reporter.cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.report.count()).toBe(0);
    await expectGarbageRejected((body) =>
      api(reporter.cookie)
        .post('/api/reports')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('guest → 401', async () => {
    const res = await report(undefined, { targetUserId: UNKNOWN_ID, reason: 'SCAM' });
    expect(res.status).toBe(401);
  });

  it('own listing / yourself → 400 CANNOT_REPORT_OWN', async () => {
    const me = await loggedInUser();
    const mine = await makeListing(me.user.id);
    const own = await report(me.cookie, { listingId: mine.id, reason: 'SCAM' });
    expect(own.status).toBe(400);
    expect(own.body.error.code).toBe('CANNOT_REPORT_OWN');
    const self = await report(me.cookie, { targetUserId: me.user.id, reason: 'SCAM' });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('CANNOT_REPORT_OWN');
  });

  it('removed / sold listing, unknown or deleted target → 404', async () => {
    const reporter = await loggedInUser();
    const seller = await createUser();
    const removed = await makeListing(seller.id, { status: 'REMOVED' });
    const sold = await makeListing(seller.id, { status: 'SOLD' });
    const gone = await createUser();
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    for (const body of [
      { listingId: removed.id, reason: 'SCAM' },
      { listingId: sold.id, reason: 'SCAM' },
      { listingId: UNKNOWN_ID, reason: 'SCAM' },
      { targetUserId: UNKNOWN_ID, reason: 'SCAM' },
      { targetUserId: gone.id, reason: 'SCAM' },
    ]) {
      expect((await report(reporter.cookie, body)).status, JSON.stringify(body)).toBe(404);
    }
  });

  it('a second OPEN report on the same target → 409 ALREADY_REPORTED; allowed again once handled', async () => {
    const reporter = await loggedInUser();
    const other = await loggedInUser();
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const first = await report(reporter.cookie, { listingId: listing.id, reason: 'SCAM' });
    expect(first.status).toBe(201);
    const again = await report(reporter.cookie, { listingId: listing.id, reason: 'OFFENSIVE' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_REPORTED');
    // someone else may report the same listing; the same user may report a user target
    expect((await report(other.cookie, { listingId: listing.id, reason: 'SCAM' })).status).toBe(
      201,
    );
    expect(
      (await report(reporter.cookie, { targetUserId: seller.id, reason: 'SCAM' })).status,
    ).toBe(201);
    await prisma.report.update({ where: { id: first.body.id }, data: { status: 'DISMISSED' } });
    expect((await report(reporter.cookie, { listingId: listing.id, reason: 'SCAM' })).status).toBe(
      201,
    );
  });

  it('rate limit: the 11th report within 10 minutes → 429', async () => {
    const reporter = await loggedInUser();
    const targets = await Promise.all(Array.from({ length: 11 }, () => createUser()));
    for (const [index, target] of targets.entries()) {
      const res = await report(reporter.cookie, { targetUserId: target.id, reason: 'SCAM' });
      expect(res.status, `report ${index + 1}`).toBe(index < 10 ? 201 : 429);
    }
    expect(await prisma.report.count()).toBe(10);
  });

  it('the database refuses a report with two targets or none (CHECK)', async () => {
    const reporter = await createUser();
    const target = await createUser();
    const listing = await makeListing(target.id);
    const base = { reporterId: reporter.id, reason: 'SCAM' as const };
    await expect(prisma.report.create({ data: base })).rejects.toThrow();
    await expect(
      prisma.report.create({ data: { ...base, listingId: listing.id, targetUserId: target.id } }),
    ).rejects.toThrow();
  });
});
