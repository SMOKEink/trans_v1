import type { CanSendDto, CannotSendReason } from '@jotia/shared';
import { prisma } from '../../lib/db';
import { isBlockedEitherWay } from '../social/service';

// THE rule "can this person write in this conversation?" (design: ONE rule, used everywhere).
// Read-only when: the listing is removed, the other person is deleted or banned, or one of the
// two blocked the other. A SOLD listing does NOT make a conversation read-only (04 §3.3): buyer
// and seller may still arrange the handover.
//
// `decide` is the pure rule (no database). `canSendMessage` loads the facts and calls it; the
// inbox loads the same facts for many conversations at once and also calls `decide`.

export interface CanSendFacts {
  listingStatus: string;
  other: { deletedAt: Date | null; bannedAt: Date | null };
  blocked: boolean;
}

export function decide(facts: CanSendFacts): CanSendDto {
  const no = (reason: CannotSendReason): CanSendDto => ({ canSend: false, reason });
  if (facts.listingStatus === 'REMOVED') return no('LISTING_REMOVED');
  if (facts.other.deletedAt) return no('OTHER_USER_DELETED');
  if (facts.other.bannedAt) return no('OTHER_USER_BANNED');
  if (facts.blocked) return no('BLOCKED');
  return { canSend: true };
}

// Used by the message route, the attachment route and the conversation header.
// Callers check membership first (404): here an unknown conversation simply throws.
export async function canSendMessage(conversationId: string, userId: string): Promise<CanSendDto> {
  const conversation = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      listing: { select: { status: true } },
      members: {
        where: { userId: { not: userId } },
        select: { user: { select: { id: true, deletedAt: true, bannedAt: true } } },
      },
    },
  });
  const other = conversation.members[0]?.user;
  if (!other) return { canSend: false, reason: 'OTHER_USER_DELETED' }; // cannot happen: 2 members
  return decide({
    listingStatus: conversation.listing.status,
    other,
    blocked: await isBlockedEitherWay(userId, other.id),
  });
}
