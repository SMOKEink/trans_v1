import type {
  CanSendDto,
  ConversationDto,
  ListingStatus,
  MessageDto,
  MessagesPageDto,
} from '@jotia/shared';
import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import { countMessageSent } from '../../lib/metrics';
import { notify } from '../../lib/notify';
import { emitToUser } from '../../lib/socket';
import { transaction, type Tx } from '../../lib/transaction';
import { isBlockedEitherWay } from '../social/service';
import { canSendMessage, decide } from './can-send';
import { unreadCounts } from './unread';
import { toConversationDto, toMessageDto, type ConversationRow } from './dto';

// Business rules of conversations and messages (design 01 "Chat & social", 04 §3). No HTTP here.
// A conversation = one buyer + one seller + one listing. Two ConversationMember rows hold what
// is personal to each person: when they last read (unread count) and when they "deleted" it
// from their inbox (hiddenAt).

const INBOX_LIMIT = 50; // the inbox is one simple list, newest conversation first (no paging)

const attachmentSelect = {
  id: true,
  mimeType: true,
  sizeBytes: true,
  originalName: true,
  previewPath: true,
  deletedAt: true,
} as const;
export const messageInclude = { attachment: { select: attachmentSelect } } as const;

const photoOrder = [
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ListingPhotoOrderByWithRelationInput[];

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// ---------- membership ----------

// Someone who is not a member gets the same 404 as a conversation that does not exist.
export async function requireMember(conversationId: string, userId: string) {
  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound();
  return member;
}

export interface SendContext {
  listingId: string;
  listingTitle: string;
  memberIds: string[];
  otherId: string;
}

// "May I write here?": membership (404), then canSendMessage (403 CANNOT_SEND + reason).
// Used by the message route, the attachment route (before AND after the file is processed).
export async function requireSendable(
  conversationId: string,
  userId: string,
): Promise<SendContext> {
  await requireMember(conversationId, userId);
  const verdict = await canSendMessage(conversationId, userId);
  if (!verdict.canSend) throw cannotSend(verdict);
  const conversation = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      listing: { select: { id: true, title: true } },
      members: { select: { userId: true } },
    },
  });
  const memberIds = conversation.members.map((m) => m.userId);
  return {
    listingId: conversation.listing.id,
    listingTitle: conversation.listing.title,
    memberIds,
    otherId: memberIds.find((id) => id !== userId) ?? userId,
  };
}

function cannotSend(verdict: CanSendDto) {
  return new AppError(403, 'CANNOT_SEND', 'Read-only conversation', undefined, undefined, {
    reason: verdict.reason ?? 'UNKNOWN',
  });
}

// ---------- starting a conversation ----------

// Returns the conversation and whether it was just created (201) or already existed (200).
export async function startConversation(userId: string, listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: {
      id: true,
      title: true,
      status: true,
      sellerId: true,
      seller: { select: { bannedAt: true, deletedAt: true } },
    },
  });
  if (!listing) throw notFound();
  if (listing.sellerId === userId) throw badRequest('CANNOT_CHAT_OWN_LISTING');
  // Blocked either way: silent 404, like a friend request (nobody learns they were blocked).
  if (await isBlockedEitherWay(userId, listing.sellerId)) throw notFound();

  const existing = await findConversation(listingId, userId);
  if (existing) return { conversation: await getConversation(existing.id, userId), created: false };

  if (listing.status !== 'AVAILABLE' && listing.status !== 'RESERVED') {
    throw conflict('LISTING_NOT_AVAILABLE');
  }
  if (listing.seller.bannedAt || listing.seller.deletedAt) throw notFound();

  try {
    const id = await transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          listingId,
          buyerId: userId,
          members: {
            create: [
              { userId, role: 'BUYER' },
              { userId: listing.sellerId, role: 'SELLER' },
            ],
          },
        },
        select: { id: true },
      });
      return conversation.id;
    });
    return { conversation: await getConversation(id, userId), created: true };
  } catch (error) {
    // Two simultaneous starts: the unique (listingId, buyerId) let only one through.
    if (!isUniqueViolation(error)) throw error;
    const winner = await findConversation(listingId, userId);
    if (!winner) throw error;
    return { conversation: await getConversation(winner.id, userId), created: false };
  }
}

const findConversation = (listingId: string, buyerId: string) =>
  prisma.conversation.findUnique({
    where: { listingId_buyerId: { listingId, buyerId } },
    select: { id: true },
  });

// ---------- reading conversations ----------

export async function totalUnread(userId: string): Promise<number> {
  const counts = await unreadCounts(userId);
  let total = 0;
  for (const count of counts.values()) total += count;
  return total;
}

// The newest message I can still see (newer than my hiddenAt) of each conversation.
async function lastMessages(userId: string, conversationIds: string[]) {
  const rows = await prisma.$queryRaw<
    {
      conversationId: string;
      senderId: string;
      body: string | null;
      createdAt: Date;
      hasAttachment: boolean;
    }[]
  >`
    SELECT DISTINCT ON (m."conversationId")
      m."conversationId" AS "conversationId", m."senderId" AS "senderId", m."body" AS body,
      m."createdAt" AS "createdAt",
      EXISTS (SELECT 1 FROM "Attachment" a WHERE a."messageId" = m.id) AS "hasAttachment"
    FROM "Message" m
    JOIN "ConversationMember" cm
      ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}::uuid
    WHERE m."conversationId" = ANY(${conversationIds}::uuid[])
      AND m."createdAt" > COALESCE(cm."hiddenAt", '-infinity'::timestamptz)
    ORDER BY m."conversationId", m."createdAt" DESC, m.id DESC`;
  return new Map(rows.map((row) => [row.conversationId, row]));
}

// Builds the DTOs of several conversations of ONE user, with a fixed number of queries
// (no query per conversation).
async function loadConversationDtos(userId: string, ids: string[]): Promise<ConversationDto[]> {
  if (ids.length === 0) return [];
  const [memberships, unread, last] = await Promise.all([
    prisma.conversationMember.findMany({
      where: { userId, conversationId: { in: ids } },
      select: {
        role: true,
        conversation: {
          select: {
            id: true,
            lastMessageAt: true,
            listing: {
              select: {
                id: true,
                title: true,
                status: true,
                photos: { orderBy: photoOrder, take: 1, select: { thumbPath: true } },
              },
            },
            members: {
              where: { userId: { not: userId } },
              select: {
                user: {
                  select: {
                    id: true,
                    username: true,
                    avatarPath: true,
                    deletedAt: true,
                    bannedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    unreadCounts(userId, ids),
    lastMessages(userId, ids),
  ]);

  const otherIds = memberships.flatMap((m) => m.conversation.members.map((o) => o.user.id));
  const blocks = await prisma.block.findMany({
    where: {
      OR: [
        { blockerId: userId, blockedId: { in: otherIds } },
        { blockedId: userId, blockerId: { in: otherIds } },
      ],
    },
    select: { blockerId: true, blockedId: true },
  });
  const blockedWith = new Set(
    blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)),
  );

  const byId = new Map<string, ConversationDto>();
  for (const membership of memberships) {
    const { conversation } = membership;
    const other = conversation.members[0]?.user;
    if (!other) continue;
    const lastRow = last.get(conversation.id);
    const row: ConversationRow = {
      id: conversation.id,
      lastMessageAt: conversation.lastMessageAt,
      listing: { ...conversation.listing, status: conversation.listing.status as ListingStatus },
      other,
      role: membership.role,
      lastMessage: lastRow ?? null,
      unreadCount: unread.get(conversation.id) ?? 0,
      verdict: decide({
        listingStatus: conversation.listing.status,
        other,
        blocked: blockedWith.has(other.id),
      }),
    };
    byId.set(conversation.id, toConversationDto(row));
  }
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// My inbox: conversations that still have a message I may see (newer than my hiddenAt), newest
// first. A conversation I deleted comes back by itself when a new message arrives.
export async function listConversations(userId: string): Promise<{ items: ConversationDto[] }> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT c.id AS id
    FROM "ConversationMember" cm
    JOIN "Conversation" c ON c.id = cm."conversationId"
    WHERE cm."userId" = ${userId}::uuid
      AND EXISTS (
        SELECT 1 FROM "Message" m
        WHERE m."conversationId" = c.id
          AND m."createdAt" > COALESCE(cm."hiddenAt", '-infinity'::timestamptz)
      )
    ORDER BY c."lastMessageAt" DESC, c.id DESC
    LIMIT ${INBOX_LIMIT}`;
  return {
    items: await loadConversationDtos(
      userId,
      rows.map((row) => row.id),
    ),
  };
}

// Header of one conversation (also works for a conversation I deleted from my inbox).
export async function getConversation(conversationId: string, userId: string) {
  await requireMember(conversationId, userId);
  const [dto] = await loadConversationDtos(userId, [conversationId]);
  if (!dto) throw notFound();
  return dto;
}

// History, newest page first; inside a page the messages are oldest → newest.
// Cursor = the id of the oldest message the client already has ("before"). We use the pair
// (createdAt, id) so two messages with the same millisecond are neither skipped nor repeated.
export async function listMessages(
  conversationId: string,
  userId: string,
  query: { before?: string | undefined; limit: number },
): Promise<MessagesPageDto> {
  const member = await requireMember(conversationId, userId);

  let cursor: Prisma.MessageWhereInput = {};
  if (query.before) {
    const pivot = await prisma.message.findFirst({
      where: { id: query.before, conversationId },
      select: { id: true, createdAt: true },
    });
    if (!pivot) throw badRequest('VALIDATION_FAILED', { before: 'INVALID' });
    cursor = {
      OR: [
        { createdAt: { lt: pivot.createdAt } },
        { createdAt: pivot.createdAt, id: { lt: pivot.id } },
      ],
    };
  }

  const rows = await prisma.message.findMany({
    where: {
      conversationId,
      ...(member.hiddenAt ? { createdAt: { gt: member.hiddenAt } } : {}),
      AND: [cursor],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1, // one more than asked: tells us whether older messages exist
    include: messageInclude,
  });
  const hasMore = rows.length > query.limit;
  const page = rows.slice(0, query.limit).reverse();
  return {
    items: page.map((row) => toMessageDto(row)),
    nextBefore: hasMore ? (page[0]?.id ?? null) : null,
  };
}

// ---------- sending ----------

// Saves a message INSIDE the caller's transaction: the message (+ its attachment), the
// conversation's lastMessageAt, the sender's lastReadAt (own messages are read) and the other
// member's grouped NEW_MESSAGES notification. The live push happens after the commit.
export async function createMessageIn(
  tx: Tx,
  afterCommit: (callback: () => void | Promise<void>) => void,
  context: SendContext & { conversationId: string; senderId: string },
  data: {
    body: string | null;
    attachment?: {
      storagePath: string;
      previewPath: string | null;
      mimeType: string;
      sizeBytes: number;
      originalName: string;
    };
  },
): Promise<MessageDto> {
  const row = await tx.message.create({
    data: {
      conversationId: context.conversationId,
      senderId: context.senderId,
      body: data.body,
      ...(data.attachment ? { attachment: { create: data.attachment } } : {}),
    },
    include: messageInclude,
  });
  await tx.conversation.update({
    where: { id: context.conversationId },
    data: { lastMessageAt: row.createdAt },
  });
  await tx.conversationMember.update({
    where: {
      conversationId_userId: { conversationId: context.conversationId, userId: context.senderId },
    },
    data: { lastReadAt: row.createdAt },
  });
  await notify(tx, afterCommit, {
    userIds: [context.otherId],
    type: 'NEW_MESSAGES',
    data: {
      conversationId: context.conversationId,
      listingId: context.listingId,
      listingTitle: context.listingTitle,
    },
    actorId: context.senderId,
    groupKey: `conversation:${context.conversationId}`,
  });
  const dto = toMessageDto(row);
  afterCommit(() => {
    pushToMembers(context.memberIds, 'message:new', context.conversationId, dto);
    countMessageSent();
  });
  return dto;
}

export function pushToMembers(
  memberIds: string[],
  event: 'message:new' | 'message:updated',
  conversationId: string,
  message: MessageDto,
) {
  for (const id of memberIds) emitToUser(id, event, { conversationId, message });
}

export async function sendMessage(conversationId: string, userId: string, body: string) {
  const context = await requireSendable(conversationId, userId);
  return transaction((tx, afterCommit) =>
    createMessageIn(tx, afterCommit, { ...context, conversationId, senderId: userId }, { body }),
  );
}

// ---------- my own state ----------

// "I read this conversation": my lastReadAt = now, and its grouped notification is read too.
export async function markRead(conversationId: string, userId: string) {
  await requireMember(conversationId, userId);
  await transaction(async (tx, afterCommit) => {
    const now = new Date();
    await tx.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: now },
    });
    await tx.notification.updateMany({
      where: { userId, groupKey: `conversation:${conversationId}`, readAt: null },
      data: { readAt: now },
    });
    afterCommit(() => emitToUser(userId, 'conversation:changed', { conversationId }));
  });
}

// "Delete from my inbox": nothing is deleted. I just remember the moment; messages before it are
// hidden FROM ME, the other person sees everything, and a newer message makes it reappear.
export async function hideConversation(conversationId: string, userId: string) {
  await requireMember(conversationId, userId);
  await transaction(async (tx, afterCommit) => {
    const now = new Date();
    await tx.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { hiddenAt: now },
    });
    await tx.notification.updateMany({
      where: { userId, groupKey: `conversation:${conversationId}`, readAt: null },
      data: { readAt: now },
    });
    afterCommit(() => emitToUser(userId, 'conversation:changed', { conversationId }));
  });
}
