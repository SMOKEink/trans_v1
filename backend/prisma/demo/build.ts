import { CATEGORY_KEYS, type Role } from '@jotia/shared';
import { prisma } from '../../src/lib/db';
import { signup, type RequestContext } from '../../src/modules/auth/service';
import { updateProfile, setAvatar } from '../../src/modules/users/service';
import { changeRole } from '../../src/modules/admin/service';
import { deleteOwnAccount } from '../../src/modules/account/service';
import { acceptRequest, blockUser, sendRequest } from '../../src/modules/social/service';
import {
  addFavorite,
  addPhoto,
  createListing,
  removeListing as removeOwnListing,
  reserveListing,
  sellListing,
  updateListing,
} from '../../src/modules/listings/service';
import { markRead, sendMessage, startConversation } from '../../src/modules/chat/service';
import { sendAttachment } from '../../src/modules/chat/attachments';
import { createRating } from '../../src/modules/ratings/service';
import { createReport } from '../../src/modules/reports/service';
import {
  handleReport,
  removeListing as removeAsModerator,
} from '../../src/modules/moderation/service';
import { banUser } from '../../src/modules/admin/service';
import { ACCOUNTS, DEMO_PASSWORD } from './accounts';
import { FIRST_CHATS, RECENT_CHATS, SECOND_CHATS, type ChatScript } from './chats';
import { DemoClock } from './clock';
import { demoPdf, PhotoSource, placeholderAvatar, placeholderPhoto } from './images';
import { LISTINGS, type ListingSpec } from './listings';

// Builds the demo dataset THROUGH THE SERVICES (the same functions the website and the public API
// call): every business rule applies, notifications and audit entries appear by themselves, and
// pictures go through the real upload pipeline. Nothing is written with a direct INSERT.
// The only direct writes: timestamps (clock.ts) and removing the build's own login sessions.

export class DemoNotEmptyError extends Error {
  constructor() {
    super(
      'make demo only runs on an empty database: run `make fclean && make` first (it erases ALL data).',
    );
    this.name = 'DemoNotEmptyError';
  }
}

export interface DemoSummary {
  counts: Record<string, number>;
  realPhotos: number; // how many real photos were found in infra/demo/photos/ (0 = placeholders)
  seconds: number;
}

// "Empty" = no listing and nobody except the super admins (created by the seed at every start).
export async function assertEmptyDatabase() {
  const [listings, users] = await Promise.all([
    prisma.listing.count(),
    prisma.user.count({ where: { role: { not: 'SUPER_ADMIN' } } }),
  ]);
  if (listings > 0 || users > 0) throw new DemoNotEmptyError();
}

const ctx: RequestContext = { ip: '127.0.0.1', userAgent: 'jotia-demo' };
type Actor = { id: string; role: Role };

export async function buildDemo(options: { log?: (message: string) => void } = {}) {
  const log = options.log ?? (() => {});
  const started = Date.now();
  await assertEmptyDatabase();

  // The staff accounts get their role from a super admin of the database (loaded by role: we never
  // need, read or print their password).
  const superAdmin = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN', deletedAt: null },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!superAdmin) {
    throw new Error(
      'No super admin found: start the backend once (its seed creates them from .env).',
    );
  }
  const root: Actor = { id: superAdmin.id, role: 'SUPER_ADMIN' };

  const clock = new DemoClock();
  const photos = new PhotoSource();
  const user: Record<string, Actor> = {};
  const listing: Record<string, { id: string; sellerId: string }> = {};
  const conversation: Record<string, string> = {};
  let imageSeed = 0;

  // ---------- small helpers (each one is a call to a real service) ----------

  async function publish(spec: ListingSpec) {
    const sellerId = user[spec.seller]!.id;
    const detail = await createListing(sellerId, {
      title: spec.title,
      description: spec.description,
      price: spec.price,
      negotiable: spec.negotiable,
      condition: spec.condition,
      categoryKey: spec.category,
      cityKey: spec.city,
    });
    listing[spec.slug] = { id: detail.id, sellerId };
    const colorIndex = CATEGORY_KEYS.indexOf(spec.category);
    for (let i = 0; i < spec.photos; i++) {
      await addPhoto(detail.id, sellerId, await photos.take(colorIndex));
    }
  }

  async function publishGroup(group: ListingSpec['group']) {
    for (const spec of LISTINGS.filter((l) => l.group === group)) await publish(spec);
    log(`  group ${group}: ${LISTINGS.filter((l) => l.group === group).length} listings`);
  }

  async function befriend(a: string, b: string) {
    await sendRequest(user[a]!.id, user[b]!.id);
    await acceptRequest(user[b]!.id, user[a]!.id);
  }

  async function chat(script: ChatScript) {
    const target = listing[script.listing]!;
    const buyerId = user[script.buyer]!.id;
    const { conversation: started } = await startConversation(buyerId, target.id);
    conversation[script.id] = started.id;
    for (const line of script.lines) {
      const sender = line.from === 'b' ? buyerId : target.sellerId;
      await sendMessage(started.id, sender, line.text);
      if (line.attach) {
        const buffer =
          line.attach.kind === 'pdf'
            ? demoPdf('Invoice and warranty (demo document)')
            : await placeholderPhoto(imageSeed % 14, imageSeed++);
        await sendAttachment(started.id, sender, { buffer, originalName: line.attach.name });
      }
    }
    // Both people have opened the conversation, except the one described as "unread".
    const members = { b: buyerId, s: target.sellerId };
    for (const side of ['b', 's'] as const) {
      if (script.unread !== side) await markRead(started.id, members[side]);
    }
  }

  const sell = (slug: string, buyer: string | null) =>
    sellListing(listing[slug]!.id, listing[slug]!.sellerId, buyer ? user[buyer]!.id : null);
  const rate = (slug: string, buyer: string, stars: number, comment: string | null) =>
    createRating(user[buyer]!.id, listing[slug]!.id, { stars, comment });
  const favorite = async (who: string, slugs: string[]) => {
    for (const slug of slugs) await addFavorite(user[who]!.id, listing[slug]!.id);
  };

  // ---------- scene 1: accounts ----------
  clock.mark(28);
  log('Accounts…');
  for (const account of ACCOUNTS) {
    const { user: created } = await signup(
      {
        email: `${account.username}@demo.ma`,
        username: account.username,
        password: DEMO_PASSWORD,
        language: account.language,
      },
      ctx,
    );
    user[account.username] = { id: created.id, role: 'USER' };
    await updateProfile(created.id, { bio: account.bio });
    if (account.avatar) {
      await setAvatar(created.id, await placeholderAvatar(ACCOUNTS.indexOf(account) * 3));
    }
    if (account.role !== 'USER') {
      await changeRole(root, created.id, account.role);
      user[account.username]!.role = account.role;
    }
  }
  const nadia = user.nadia!;

  // ---------- scene 2: friends ----------
  clock.mark(26);
  log('Friends…');
  await befriend('karim', 'salma');
  await befriend('karim', 'youssef');
  await befriend('salma', 'imane');
  await befriend('youssef', 'omar');
  await befriend('imane', 'karim');

  // ---------- scene 3: the first listings ----------
  clock.mark(24);
  log('Listings…');
  await publishGroup(1);

  // ---------- scene 4: first favorites and chats ----------
  clock.mark(21);
  log('Favorites and chats…');
  await favorite('salma', ['laptopdell', 'galaxya54']);
  await favorite('omar', ['laptopdell', 'galaxya54']);
  await favorite('imane', ['galaxya54']);
  for (const script of FIRST_CHATS) await chat(script);

  // ---------- scene 5: more listings ----------
  clock.mark(17);
  await publishGroup(2);

  // ---------- scene 6: sales, a reservation, a removal by its seller ----------
  clock.mark(15);
  log('Sales…');
  await sell('iphone13', 'salma');
  await sell('ps5', 'imane');
  await sell('galaxys21', 'ex_client');
  await sell('tablebasse', 'salma');
  await sell('ps4', 'salma');
  await sell('perceuse', null); // sold outside jotia: nobody to rate
  await reserveListing(listing.gamingpc!.id, listing.gamingpc!.sellerId);
  await removeOwnListing({ listingId: listing.velo!.id, actor: user.youssef! });

  // ---------- scene 7: chats about the second group ----------
  clock.mark(14);
  for (const script of SECOND_CHATS) await chat(script);
  await reserveListing(listing.caftan!.id, listing.caftan!.sellerId);
  await reserveListing(listing.lavelinge!.id, listing.lavelinge!.sellerId);
  await favorite('salma', ['caftan', 'tapis']);

  // ---------- scene 8: ratings ----------
  clock.mark(13);
  log('Ratings…');
  await rate(
    'iphone13',
    'salma',
    5,
    'Vendeur sérieux, téléphone conforme à la description. Merci !',
  );
  await rate(
    'ps5',
    'imane',
    4,
    'Bonne console, remise en main propre. Un peu en retard au rendez-vous.',
  );
  await rate('galaxys21', 'ex_client', 5, 'ممتاز، هاتف نظيف وسعر معقول.');
  await rate('ps4', 'salma', 4, 'Smooth deal, the console works fine.');
  // (the table bought by salma stays unrated: she sees the "rate this seller" prompt)

  // ---------- scene 9: more listings ----------
  clock.mark(10);
  await publishGroup(3);

  // ---------- scene 10: moderation (reports, removals, a ban) ----------
  clock.mark(8);
  log('Moderation…');
  const scam = await createReport(user.salma!.id, {
    listingId: listing.iphonescam!.id,
    reason: 'SCAM',
    comment: 'Prix irréaliste et paiement avant livraison exigé.',
  });
  await removeAsModerator(
    nadia,
    listing.iphonescam!.id,
    'Suspected scam: unrealistic price, payment before delivery.',
    scam.id,
  );
  const puppy = await createReport(user.omar!.id, {
    listingId: listing.puppy!.id,
    reason: 'FORBIDDEN_ITEM',
    comment: 'La vente d’animaux est interdite sur le site.',
  });
  await removeAsModerator(
    nadia,
    listing.puppy!.id,
    'Animals cannot be sold on jotia (forbidden item).',
    puppy.id,
  ); // the chat with salma becomes read-only
  const spammer = await createReport(user.karim!.id, {
    targetUserId: user.rachid_promo!.id,
    reason: 'SCAM',
    comment: 'Annonces trompeuses et messages de spam.',
  });
  await handleReport(nadia, spammer.id, 'RESOLVED', 'Account banned.');
  await banUser(nadia, user.rachid_promo!.id, 'Repeated scam listings and spam messages.');

  // ---------- scene 11: an account is deleted ----------
  clock.mark(6);
  log('Deleted account…');
  await deleteOwnAccount(user.ex_client!.id, { password: DEMO_PASSWORD });

  // ---------- scene 12: the newest listings, two reports left OPEN ----------
  clock.mark(5);
  await publishGroup(4);
  await createReport(user.omar!.id, {
    listingId: listing.rolex!.id,
    reason: 'FORBIDDEN_ITEM',
    comment: 'Réplique de montre de luxe : contrefaçon.',
  });
  await createReport(user.imane!.id, {
    targetUserId: user.omar!.id,
    reason: 'OFFENSIVE',
    comment: 'Messages insultants après une négociation.',
  });
  await blockUser(user.imane!.id, user.omar!.id);

  // ---------- scene 13: recent favorites, chats with unread messages, price drops ----------
  clock.mark(3);
  log('Recent activity…');
  await favorite('salma', ['macbook']);
  await favorite('karim', ['jbl', 'headphones']);
  await favorite('omar', ['vinyl']);
  await favorite('imane', ['tv']);
  for (const script of RECENT_CHATS) await chat(script);
  await reserveListing(listing.camera!.id, listing.camera!.sellerId);
  // Price drops AFTER the favorites: favoriters and people who chatted get a notification.
  await updateListing(listing.laptopdell!.id, user.youssef!.id, { price: 7900 });
  await updateListing(listing.galaxya54!.id, user.karim!.id, { price: 2100 });
  await updateListing(listing.canape!.id, user.imane!.id, { price: 1500 });

  // ---------- scene 14: yesterday ----------
  clock.mark(1);
  await sendRequest(user.omar!.id, user.karim!.id); // pending, waiting for karim
  await sendRequest(user.youssef!.id, user.salma!.id); // pending, waiting for salma

  // Our own build sessions are useless (nobody knows their tokens): remove them, then move the
  // timestamps into the past.
  await prisma.session.deleteMany();
  await clock.applyTimeline();

  return {
    counts: await countRows(),
    realPhotos: photos.realCount,
    seconds: Math.round((Date.now() - started) / 100) / 10,
  } satisfies DemoSummary;
}

async function countRows(): Promise<Record<string, number>> {
  const [byStatus, byReport, byFriendship] = await Promise.all([
    prisma.listing.groupBy({ by: ['status'], _count: true }),
    prisma.report.groupBy({ by: ['status'], _count: true }),
    prisma.friendship.groupBy({ by: ['status'], _count: true }),
  ]);
  const counts: Record<string, number> = {
    users: await prisma.user.count(),
    'users banned': await prisma.user.count({ where: { bannedAt: { not: null } } }),
    'users deleted (anonymized)': await prisma.user.count({ where: { deletedAt: { not: null } } }),
    listings: await prisma.listing.count(),
  };
  for (const row of byStatus) counts[`listings ${row.status}`] = row._count;
  counts['listing photos'] = await prisma.listingPhoto.count();
  counts.favorites = await prisma.favorite.count();
  counts.ratings = await prisma.rating.count();
  counts.conversations = await prisma.conversation.count();
  counts.messages = await prisma.message.count();
  counts.attachments = await prisma.attachment.count();
  for (const row of byFriendship) counts[`friendships ${row.status}`] = row._count;
  counts.blocks = await prisma.block.count();
  for (const row of byReport) counts[`reports ${row.status}`] = row._count;
  counts['audit entries'] = await prisma.auditLog.count();
  counts.notifications = await prisma.notification.count();
  return counts;
}
