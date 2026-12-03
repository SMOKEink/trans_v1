import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageQueryRejected, expectGarbageRejected } from './helpers/garbage';
import { createUser, loggedInUser } from './helpers/factories';
import { png } from './helpers/images';
import { chatPair } from './helpers/chat';
import { makeFavorite, makeListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { processListingPhoto, storedFilePath } from '../src/lib/files';
import { canSendMessage } from '../src/modules/chat/can-send';

beforeEach(resetDatabase);
afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

async function makeReport(
  reporterId: string,
  target: { listingId?: string; targetUserId?: string },
  createdAt?: Date,
) {
  return prisma.report.create({
    data: {
      reporterId,
      reason: 'SCAM',
      comment: 'looks fake',
      ...target,
      ...(createdAt ? { createdAt } : {}),
    },
  });
}

describe('F14 GET /api/mod/reports', () => {
  it('user → 403, guest → 401, garbage query → 4xx', async () => {
    const user = await loggedInUser();
    expect((await api(user.cookie).get('/api/mod/reports')).status).toBe(403);
    expect((await api().get('/api/mod/reports')).status).toBe(401);
    const mod = await loggedInUser({ role: 'MODERATOR' });
    await expectGarbageQueryRejected((query) =>
      api(mod.cookie).get('/api/mod/reports').query(query),
    );
    expect((await api(mod.cookie).get('/api/mod/reports?status=NOPE')).status).toBe(400);
  });

  it('moderator: oldest open first, filters, counts of other open reports and rank flags', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const seller = await createUser();
    const adminSeller = await createUser({ role: 'ADMIN' });
    const reporterA = await createUser();
    const reporterB = await createUser();
    const userTarget = await createUser();
    const normalListing = await makeListing(seller.id, { title: 'Normal' });
    const adminListing = await makeListing(adminSeller.id, { title: 'Admin item' });
    const t = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const r1 = await makeReport(reporterA.id, { listingId: normalListing.id }, t(30));
    const r2 = await makeReport(reporterB.id, { listingId: normalListing.id }, t(20));
    const r3 = await makeReport(reporterA.id, { listingId: adminListing.id }, t(10));
    const r4 = await makeReport(reporterA.id, { targetUserId: userTarget.id }, t(5));
    const r5 = await makeReport(reporterA.id, { targetUserId: adminSeller.id }, t(1));
    await prisma.report.update({
      where: { id: r5.id },
      data: { status: 'DISMISSED', handledById: mod.user.id, handledAt: new Date() },
    });

    const open = await api(mod.cookie).get('/api/mod/reports');
    expect(open.status).toBe(200);
    expect(open.body.total).toBe(4);
    expect(open.body.items.map((i: { id: string }) => i.id)).toEqual([r1.id, r2.id, r3.id, r4.id]);
    const [first, , adminOne, userOne] = open.body.items;
    expect(first).toMatchObject({
      reason: 'SCAM',
      comment: 'looks fake',
      status: 'OPEN',
      otherOpenReports: 1,
      reporter: { id: reporterA.id, username: reporterA.username },
      target: {
        type: 'listing',
        listing: { id: normalListing.id, title: 'Normal', sellerUsername: seller.username },
      },
      flags: { canRemoveListing: true, canBanUser: false },
    });
    expect(adminOne.flags).toEqual({ canRemoveListing: false, canBanUser: false });
    expect(adminOne.otherOpenReports).toBe(0);
    expect(userOne.target).toMatchObject({
      type: 'user',
      user: { id: userTarget.id, role: 'USER' },
    });
    expect(userOne.flags).toEqual({ canRemoveListing: false, canBanUser: true });
    expect(JSON.stringify(open.body)).not.toContain('email');

    const listings = await api(mod.cookie).get('/api/mod/reports?targetType=listing');
    expect(listings.body.total).toBe(3);
    const handled = await api(mod.cookie).get('/api/mod/reports?status=DISMISSED');
    expect(handled.body.items).toHaveLength(1);
    expect(handled.body.items[0]).toMatchObject({
      handledBy: { id: mod.user.id },
      flags: { canBanUser: false }, // an admin: not below a moderator
    });

    // an admin may act on the moderator-level and admin-below targets differently
    const admin = await loggedInUser({ role: 'ADMIN' });
    const asAdmin = await api(admin.cookie).get('/api/mod/reports?targetType=listing');
    const flagsByTitle = Object.fromEntries(
      asAdmin.body.items.map((i: { target: { listing: { title: string } }; flags: unknown }) => [
        i.target.listing.title,
        i.flags,
      ]),
    );
    expect(flagsByTitle['Admin item']).toMatchObject({ canRemoveListing: false }); // equal rank
    expect(flagsByTitle['Normal']).toMatchObject({ canRemoveListing: true });
  });

  it('a deleted reporter is shown without a name', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const reporter = await createUser();
    const target = await createUser();
    await makeReport(reporter.id, { targetUserId: target.id });
    await prisma.user.update({ where: { id: reporter.id }, data: { deletedAt: new Date() } });
    const res = await api(mod.cookie).get('/api/mod/reports');
    expect(res.body.items[0].reporter.username).toBeNull();
  });
});

describe('F14 dismiss / resolve', () => {
  it.each(['dismiss', 'resolve'] as const)(
    '%s: handled once, audit row, reporter (only) told without details',
    async (action) => {
      const mod = await loggedInUser({ role: 'MODERATOR' });
      const other = await createUser({ role: 'ADMIN' });
      const reporter = await createUser();
      const target = await createUser();
      const row = await makeReport(reporter.id, { targetUserId: target.id });

      const res = await api(mod.cookie)
        .post(`/api/mod/reports/${row.id}/${action}`)
        .send({ note: ' checked ' });
      expect(res.status).toBe(204);
      const after = await prisma.report.findUniqueOrThrow({ where: { id: row.id } });
      expect(after).toMatchObject({
        status: action === 'dismiss' ? 'DISMISSED' : 'RESOLVED',
        handledById: mod.user.id,
        resolutionNote: 'checked',
      });
      expect(after.handledAt).not.toBeNull();

      const audit = await prisma.auditLog.findMany({ where: { actorId: mod.user.id } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        action: action === 'dismiss' ? 'REPORT_DISMISSED' : 'REPORT_RESOLVED',
        targetUserId: target.id,
      });

      const notes = await prisma.notification.findMany({ where: { type: 'REPORT_HANDLED' } });
      expect(notes).toHaveLength(1);
      expect(notes[0]!.userId).toBe(reporter.id);
      expect(notes[0]!.data).toEqual({ reportId: row.id }); // no outcome, no note
      expect(notes.some((n) => n.userId === other.id)).toBe(false);

      const again = await api(mod.cookie).post(`/api/mod/reports/${row.id}/${action}`).send({});
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('REPORT_ALREADY_HANDLED');
    },
  );

  it('two moderators at once: one 204, one 409, one notification', async () => {
    const a = await loggedInUser({ role: 'MODERATOR' });
    const b = await loggedInUser({ role: 'MODERATOR' });
    const reporter = await createUser();
    const target = await createUser();
    const row = await makeReport(reporter.id, { targetUserId: target.id });
    const results = await Promise.all([
      api(a.cookie).post(`/api/mod/reports/${row.id}/dismiss`).send({}),
      api(b.cookie).post(`/api/mod/reports/${row.id}/resolve`).send({}),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(await prisma.notification.count({ where: { type: 'REPORT_HANDLED' } })).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('user → 403, guest → 401, unknown → 404, bad id → 400, garbage body → 4xx', async () => {
    const user = await loggedInUser();
    const mod = await loggedInUser({ role: 'MODERATOR' });
    expect(
      (await api(user.cookie).post(`/api/mod/reports/${UNKNOWN_ID}/dismiss`).send({})).status,
    ).toBe(403);
    expect((await api().post(`/api/mod/reports/${UNKNOWN_ID}/dismiss`).send({})).status).toBe(401);
    expect(
      (await api(mod.cookie).post(`/api/mod/reports/${UNKNOWN_ID}/resolve`).send({})).status,
    ).toBe(404);
    expect((await api(mod.cookie).post('/api/mod/reports/xyz/resolve').send({})).status).toBe(400);
    const note = await api(mod.cookie)
      .post(`/api/mod/reports/${UNKNOWN_ID}/resolve`)
      .send({ note: 'x'.repeat(501) });
    expect(note.status).toBe(400);
    await expectGarbageRejected((body) =>
      api(mod.cookie)
        .post(`/api/mod/reports/${UNKNOWN_ID}/dismiss`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });
});

describe('F14 POST /api/mod/listings/:id/remove', () => {
  const onDisk = (path: string) => existsSync(storedFilePath('public', path));

  it('removes a SOLD listing: seller told with the reason, watchers told, favorites + photos gone, chat read-only, rating kept, audit row', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const { seller, buyer, listing, conversationId } = await chatPair();
    const fan = await createUser();
    await prisma.listing.update({
      where: { id: listing.id },
      data: { status: 'SOLD', buyerId: buyer.user.id, soldAt: new Date() },
    });
    await prisma.rating.create({
      data: { listingId: listing.id, raterId: buyer.user.id, sellerId: seller.user.id, stars: 5 },
    });
    await makeFavorite(fan.id, listing.id);
    const stored = await processListingPhoto(await png());
    await prisma.listingPhoto.create({
      data: { listingId: listing.id, path: stored.path, thumbPath: stored.previewPath! },
    });
    expect(onDisk(stored.path)).toBe(true);

    const res = await api(mod.cookie)
      .post(`/api/mod/listings/${listing.id}/remove`)
      .send({ reason: ' Forbidden item ' });
    expect(res.status).toBe(204);

    const row = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(row).toMatchObject({
      status: 'REMOVED',
      removedById: mod.user.id,
      removedReason: 'Forbidden item',
    });
    expect(await prisma.rating.count({ where: { listingId: listing.id } })).toBe(1);
    expect(await prisma.favorite.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await prisma.listingPhoto.count({ where: { listingId: listing.id } })).toBe(0);
    expect(onDisk(stored.path)).toBe(false);

    const bySeller = await prisma.notification.findMany({
      where: { type: 'LISTING_REMOVED_BY_MODERATOR' },
    });
    expect(bySeller).toHaveLength(1);
    expect(bySeller[0]).toMatchObject({ userId: seller.user.id });
    expect(bySeller[0]!.data).toMatchObject({ listingId: listing.id, reason: 'Forbidden item' });
    const watchers = await prisma.notification.findMany({ where: { type: 'LISTING_REMOVED' } });
    expect(watchers.map((n) => n.userId).sort()).toEqual([fan.id, buyer.user.id].sort());

    expect(await canSendMessage(conversationId, buyer.user.id)).toMatchObject({
      canSend: false,
      reason: 'LISTING_REMOVED',
    });

    const audit = await prisma.auditLog.findMany({ where: { action: 'LISTING_REMOVED' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: mod.user.id,
      targetListingId: listing.id,
      targetUserId: seller.user.id,
    });
    expect(audit[0]!.details).toEqual({ reason: 'Forbidden item' });
  });

  it('rank rule on the seller: moderator cannot touch a moderator / admin listing (403), admin can remove a moderator listing', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const admin = await loggedInUser({ role: 'ADMIN' });
    const otherMod = await createUser({ role: 'MODERATOR' });
    const adminSeller = await createUser({ role: 'ADMIN' });
    const modListing = await makeListing(otherMod.id);
    const adminListing = await makeListing(adminSeller.id);
    const own = await makeListing(mod.user.id);

    for (const id of [modListing.id, adminListing.id, own.id]) {
      const res = await api(mod.cookie)
        .post(`/api/mod/listings/${id}/remove`)
        .send({ reason: 'x' });
      expect(res.status, id).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expect(await prisma.listing.count({ where: { status: 'REMOVED' } })).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);

    const ok = await api(admin.cookie)
      .post(`/api/mod/listings/${modListing.id}/remove`)
      .send({ reason: 'x' });
    expect(ok.status).toBe(204);
    const nope = await api(admin.cookie)
      .post(`/api/mod/listings/${adminListing.id}/remove`)
      .send({ reason: 'x' });
    expect(nope.status).toBe(403);
  });

  it('reason required, unknown 404, already removed 409, user 403, guest 401, garbage 4xx', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const user = await loggedInUser();
    const seller = await createUser();
    const listing = await makeListing(seller.id);
    const removed = await makeListing(seller.id, { status: 'REMOVED' });
    const post = (cookie: string | undefined, id: string, body: unknown) =>
      api(cookie)
        .post(`/api/mod/listings/${id}/remove`)
        .send(body as object);

    for (const body of [
      {},
      { reason: '' },
      { reason: '   ' },
      { reason: 'x'.repeat(501) },
      { reason: 'ok', extra: 1 },
    ]) {
      expect((await post(mod.cookie, listing.id, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await post(mod.cookie, UNKNOWN_ID, { reason: 'x' })).status).toBe(404);
    const again = await post(mod.cookie, removed.id, { reason: 'x' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_LISTING_STATE');
    expect((await post(user.cookie, listing.id, { reason: 'x' })).status).toBe(403);
    expect((await post(undefined, listing.id, { reason: 'x' })).status).toBe(401);
    expect((await post(mod.cookie, 'xyz', { reason: 'x' })).status).toBe(400);
    await expectGarbageRejected((body) =>
      api(mod.cookie)
        .post(`/api/mod/listings/${listing.id}/remove`)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe(
      'AVAILABLE',
    );
  });

  it('with reportId: every open report on the listing is resolved in the same step and its reporter told', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const seller = await createUser();
    const a = await createUser();
    const b = await createUser();
    const listing = await makeListing(seller.id);
    const elsewhere = await makeListing(seller.id);
    const ra = await makeReport(a.id, { listingId: listing.id });
    const rb = await makeReport(b.id, { listingId: listing.id });
    const rOther = await makeReport(a.id, { listingId: elsewhere.id });

    const res = await api(mod.cookie)
      .post(`/api/mod/listings/${listing.id}/remove`)
      .send({ reason: 'scam', reportId: ra.id });
    expect(res.status).toBe(204);
    const rows = await prisma.report.findMany({ where: { listingId: listing.id } });
    expect(rows.every((r) => r.status === 'RESOLVED' && r.handledById === mod.user.id)).toBe(true);
    expect((await prisma.report.findUniqueOrThrow({ where: { id: rOther.id } })).status).toBe(
      'OPEN',
    );
    const notes = await prisma.notification.findMany({ where: { type: 'REPORT_HANDLED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([a.id, b.id].sort());
    expect(notes.map((n) => (n.data as { reportId: string }).reportId).sort()).toEqual(
      [ra.id, rb.id].sort(),
    );
    const audit = await prisma.auditLog.findMany({ where: { action: 'REPORT_RESOLVED' } });
    expect(audit).toHaveLength(2);
  });

  it('reportId of another listing → 404 and nothing changes; a rank failure leaves reports open', async () => {
    const mod = await loggedInUser({ role: 'MODERATOR' });
    const seller = await createUser();
    const adminSeller = await createUser({ role: 'ADMIN' });
    const reporter = await createUser();
    const mine = await makeListing(seller.id);
    const other = await makeListing(seller.id);
    const adminListing = await makeListing(adminSeller.id);
    const wrong = await makeReport(reporter.id, { listingId: other.id });
    const forAdmin = await makeReport(reporter.id, { listingId: adminListing.id });

    const bad = await api(mod.cookie)
      .post(`/api/mod/listings/${mine.id}/remove`)
      .send({ reason: 'x', reportId: wrong.id });
    expect(bad.status).toBe(404);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: mine.id } })).status).toBe(
      'AVAILABLE',
    );

    const denied = await api(mod.cookie)
      .post(`/api/mod/listings/${adminListing.id}/remove`)
      .send({ reason: 'x', reportId: forAdmin.id });
    expect(denied.status).toBe(403);
    expect((await prisma.report.findUniqueOrThrow({ where: { id: forAdmin.id } })).status).toBe(
      'OPEN',
    );
  });
});
