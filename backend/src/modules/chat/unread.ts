import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/db';

// Unread messages per conversation: messages from the OTHER person newer than the later of
// my lastReadAt and my hiddenAt (04 §3.4: what I deleted from my inbox is never "unread").
export async function unreadCounts(userId: string, conversationIds?: string[]) {
  const only = conversationIds
    ? Prisma.sql`AND m."conversationId" = ANY(${conversationIds}::uuid[])`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<{ conversationId: string; count: number }[]>`
    SELECT m."conversationId" AS "conversationId", COUNT(*)::int AS count
    FROM "Message" m
    JOIN "ConversationMember" cm
      ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}::uuid
    WHERE m."senderId" <> ${userId}::uuid
      AND m."createdAt" > COALESCE(GREATEST(cm."lastReadAt", cm."hiddenAt"), '-infinity'::timestamptz)
      ${only}
    GROUP BY m."conversationId"`;
  return new Map(rows.map((row) => [row.conversationId, row.count]));
}
