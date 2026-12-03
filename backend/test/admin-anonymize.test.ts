import { afterAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { api } from './helpers/http';
import { chatPair, say } from './helpers/chat';
import { createUser, loggedInUser, TEST_PASSWORD } from './helpers/factories';
import { png } from './helpers/images';
import { makeListing } from './helpers/listings';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';
import { storedFilePath } from '../src/lib/files';
import { anonymizeUser } from '../src/lib/anonymize';
import { transaction } from '../src/lib/transaction';

afterAll(() => rm(config.UPLOADS_DIR, { recursive: true, force: true }));

const publicOnDisk = (path: string) => existsSync(storedFilePath('public', path));
const privateOnDisk = (path: string) => existsSync(storedFilePath('private', path));

// A rich account to delete: the SELLER of a chat pair, with everything the anonymizer must handle.
async function richSeller() {
  const pair = await chatPair({ title: 'Active bike' });
  const { seller, buyer } = pair;
  const picture = await png(120, 120);
  // avatar + a listing photo (public files)
  expect(
    (
      await api(seller.cookie)
        .put('/api/users/me/avatar')
        .attach('avatar', picture, { filename: 'a.png', contentType: 'image/png' })
    ).status,
  ).toBe(200);
  expect(
    (
      await api(seller.cookie)
        .post(`/api/listings/${pair.listing.id}/photos`)
        .attach('photo', picture, { filename: 'p.png', contentType: 'image/png' })
    ).status,
  ).toBe(201);
  // the seller sends a file in the chat (private file)
  const sent = await api(seller.cookie)
    .post(`/api/conversations/${pair.conversationId}/attachments`)
    .attach('file', picture, { filename: 'f.png', contentType: 'image/png' });
  expect(sent.status).toBe(201);
  await say(seller.cookie, pair.conversationId, 'hello there');

  // a SOLD listing with a rating (must stay)
  const sold = await makeListing(seller.user.id, { title: 'Sold thing', status: 'SOLD' });
  await prisma.listing.update({ where: { id: sold.id }, data: { buyerId: buyer.user.id } });
  await prisma.rating.create({
    data: { listingId: sold.id, raterId: buyer.user.id, sellerId: seller.user.id, stars: 5 },
  });
  // someone else's listing the seller favorited, a friend, a blocked person, an API key, backup codes
  const other = await createUser();
  const othersListing = await makeListing(other.id, { title: 'Other thing' });
  expect((await api(seller.cookie).put(`/api/listings/${othersListing.id}/favorite`)).status).toBe(
    204,
  );
  const friend = await loggedInUser();
  await api(seller.cookie).post('/api/friends/requests').send({ userId: friend.user.id });
  await api(friend.cookie).post(`/api/friends/requests/${seller.user.id}/accept`);
  const blocked = await loggedInUser();
  await api(seller.cookie).post('/api/blocks').send({ userId: blocked.user.id });
  await api(blocked.cookie).post('/api/blocks').send({ userId: seller.user.id });
  expect((await api(seller.cookie).post('/api/api-keys').send({ name: 'k' })).status).toBe(201);
  await prisma.backupCode.create({ data: { userId: seller.user.id, codeHash: 'a'.repeat(64) } });
  await prisma.notification.create({
    data: { userId: seller.user.id, type: 'TWO_FACTOR_ENABLED', data: {} },
  });
  // fields that must be wiped
  await prisma.user.update({
    where: { id: seller.user.id },
    data: {
      bio: 'about me',
      twoFactorSecret: 'secret',
      twoFactorEnabledAt: new Date(),
      twoFactorLastStep: 5,
      banReason: null,
    },
  });
  const photo = await prisma.listingPhoto.findFirstOrThrow({
    where: { listingId: pair.listing.id },
  });
  const attachment = await prisma.attachment.findFirstOrThrow({
    where: { message: { senderId: seller.user.id } },
  });
  return { ...pair, sold, othersListing, friend, photo, attachment, blocked };
}

describe('F11 anonymize (admin delete)', () => {
  it('wipes everything personal, removes active listings, keeps history, closes the chat', async () => {
    const s = await richSeller();
    const avatarPath = (await prisma.user.findUniqueOrThrow({ where: { id: s.seller.user.id } }))
      .avatarPath!;
    expect(publicOnDisk(avatarPath)).toBe(true);
    expect(publicOnDisk(s.photo.path)).toBe(true);
    expect(privateOnDisk(s.attachment.storagePath)).toBe(true);
    // the buyer favorited the active listing too: a watcher to be told
    await api(s.buyer.cookie).put(`/api/listings/${s.listing.id}/favorite`);

    const admin = await loggedInUser({ role: 'ADMIN' });
    const res = await api(admin.cookie).delete(`/api/admin/users/${s.seller.user.id}`);
    expect(res.status).toBe(204);

    // 1. the row: every personal field wiped, username deleted-<12 hex>
    const row = await prisma.user.findUniqueOrThrow({ where: { id: s.seller.user.id } });
    expect(row.username).toMatch(/^deleted-[0-9a-f]{12}$/);
    expect(row.username.length).toBeLessThanOrEqual(20);
    expect(row).toMatchObject({
      email: null,
      passwordHash: null,
      fortyTwoId: null,
      avatarPath: null,
      bio: '',
      banReason: null,
      role: 'USER',
      twoFactorSecret: null,
      twoFactorEnabledAt: null,
      twoFactorLastStep: null,
    });
    expect(row.deletedAt).not.toBeNull();

    // 2. rows that die with the account
    const id = s.seller.user.id;
    expect(await prisma.session.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.backupCode.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.apiKey.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.favorite.count({ where: { userId: id } })).toBe(0);
    expect(
      await prisma.friendship.count({ where: { OR: [{ userLowId: id }, { userHighId: id }] } }),
    ).toBe(0);
    expect(
      await prisma.block.count({ where: { OR: [{ blockerId: id }, { blockedId: id }] } }),
    ).toBe(0);
    expect(await prisma.notification.count({ where: { userId: id } })).toBe(0);

    // 3. listings: active removed (photos, favorites gone, watchers told), sold kept
    const active = await prisma.listing.findUniqueOrThrow({ where: { id: s.listing.id } });
    expect(active).toMatchObject({ status: 'REMOVED', removedById: id });
    expect(await prisma.listingPhoto.count({ where: { listingId: s.listing.id } })).toBe(0);
    expect(await prisma.favorite.count({ where: { listingId: s.listing.id } })).toBe(0);
    const told = await prisma.notification.findFirstOrThrow({
      where: { userId: s.buyer.user.id, type: 'LISTING_REMOVED' },
    });
    expect(told.actorId).toBe(id); // shown as "Deleted user"
    const sold = await prisma.listing.findUniqueOrThrow({ where: { id: s.sold.id } });
    expect(sold.status).toBe('SOLD');
    expect(await prisma.rating.count({ where: { sellerId: id } })).toBe(1);

    // 4. files: avatar, photo, sent attachment all deleted from disk; row marked deleted
    expect(publicOnDisk(avatarPath)).toBe(false);
    expect(publicOnDisk(s.photo.path)).toBe(false);
    expect(publicOnDisk(s.photo.thumbPath)).toBe(false);
    expect(privateOnDisk(s.attachment.storagePath)).toBe(false);
    expect(
      (await prisma.attachment.findUniqueOrThrow({ where: { id: s.attachment.id } })).deletedAt,
    ).not.toBeNull();

    // 5. the other side of the chat: "Deleted user", read-only, messages stay
    const header = await api(s.buyer.cookie).get(`/api/conversations/${s.conversationId}`);
    expect(header.body.otherUser).toMatchObject({ deleted: true, avatarUrl: null });
    expect(header.body).toMatchObject({ canSend: false });
    // (the active listing is removed, so that chat says LISTING_REMOVED; the chat about the SOLD
    // listing shows the "other user deleted" reason)
    const soldChat = await prisma.conversation.create({
      data: {
        listingId: s.sold.id,
        buyerId: s.buyer.user.id,
        members: {
          create: [
            { userId: s.buyer.user.id, role: 'BUYER' },
            { userId: id, role: 'SELLER' },
          ],
        },
      },
    });
    const sent = await say(s.buyer.cookie, soldChat.id, 'still there?');
    expect(sent.status).toBe(403);
    expect(sent.body.error.details.reason).toBe('OTHER_USER_DELETED');
    const messages = await api(s.buyer.cookie).get(
      `/api/conversations/${s.conversationId}/messages`,
    );
    expect(messages.status).toBe(200);
    expect(JSON.stringify(messages.body)).toContain('hello there');

    // 6. gone from the public world and from login
    expect((await api().get(`/api/users/${s.seller.user.username}`)).status).toBe(404);
    expect((await api().get(`/api/users/${row.username}`)).status).toBe(404);
    expect((await api(s.seller.cookie).get('/api/auth/me')).status).toBe(401);
    const login = await api().post('/api/auth/login').send({
      email: s.seller.user.email,
      password: TEST_PASSWORD,
    });
    expect(login.status).toBe(401);
    expect((await api().get('/api/listings').query({ q: 'Active' })).body.items).toHaveLength(0);
    const friends = await api(s.friend.cookie).get('/api/friends');
    expect(JSON.stringify(friends.body)).not.toContain(row.username);

    // 7. the freed email can be used again
    const signup = await api().post('/api/auth/signup').send({
      username: 'comeback',
      email: s.seller.user.email,
      password: 'Valid-pass-123!',
      language: 'EN',
    });
    expect(signup.status).toBe(201);

    // 8. staff still see the deleted row, and the audit trail
    const list = await api(admin.cookie).get('/api/admin/users').query({ status: 'deleted' });
    expect(list.body.items.map((u: { id: string }) => u.id)).toContain(id);
  });

  it('notifications caused by a deleted user show "Deleted user" (no name leaks)', async () => {
    const s = await richSeller();
    await api(s.buyer.cookie).put(`/api/listings/${s.listing.id}/favorite`);
    await anonymizeNow(s.seller.user.id);
    const list = await api(s.buyer.cookie).get('/api/notifications');
    const removed = list.body.items.find((n: { type: string }) => n.type === 'LISTING_REMOVED');
    expect(removed.actor).toMatchObject({ username: '', deleted: true, avatarUrl: null });
  });

  it('is idempotent-safe: a second anonymize does nothing; concurrent deletes → one 204, one 404', async () => {
    const admin = await loggedInUser({ role: 'ADMIN' });
    const admin2 = await loggedInUser({ role: 'ADMIN' });
    const target = await createUser();
    const results = await Promise.all([
      api(admin.cookie).delete(`/api/admin/users/${target.id}`),
      api(admin2.cookie).delete(`/api/admin/users/${target.id}`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
    expect(
      await prisma.auditLog.count({ where: { action: 'USER_DELETED', targetUserId: target.id } }),
    ).toBe(1);
    expect(await anonymizeNow(target.id)).toBe(false);
  });

  it('a deleted admin loses their rank (role USER) and cannot act any more', async () => {
    const superAdmin = await loggedInUser({ role: 'SUPER_ADMIN' });
    const admin = await loggedInUser({ role: 'ADMIN' });
    expect((await api(superAdmin.cookie).delete(`/api/admin/users/${admin.user.id}`)).status).toBe(
      204,
    );
    expect((await api(admin.cookie).get('/api/admin/users')).status).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.user.id } })).role).toBe(
      'USER',
    );
  });

  it('the 42 link is wiped so the same 42 id can sign up again', async () => {
    const user = await prisma.user.create({
      data: { username: 'ft_user', authProvider: 'FORTY_TWO', fortyTwoId: 424242 },
    });
    await anonymizeNow(user.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.fortyTwoId).toBeNull();
    // a fresh account with the same 42 id is now possible
    await prisma.user.create({
      data: { username: 'ft_user2', authProvider: 'FORTY_TWO', fortyTwoId: 424242 },
    });
  });
});

function anonymizeNow(userId: string) {
  return transaction((tx, afterCommit) => anonymizeUser(tx, afterCommit, userId));
}
