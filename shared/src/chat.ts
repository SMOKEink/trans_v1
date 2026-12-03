import { LIMITS, text, uuidSchema } from './common';
import type { ListingStatus } from './lists';
import { z } from './zod';

// Chat (F09): schemas for the requests and the shapes of the answers.

// ---------- requests ----------

// GET /api/conversations takes no query parameter (unknown ones are refused)
export const inboxQuerySchema = z.strictObject({});

// POST /api/conversations
export const startConversationSchema = z.strictObject({ listingId: uuidSchema });

// POST /api/conversations/:id/messages (trimmed, 1-2000 characters)
export const sendMessageSchema = z.strictObject({ body: text(1, LIMITS.messageMax) });

// GET /api/conversations/:id/messages?before=<messageId>&limit=30
export const MESSAGES_PAGE_DEFAULT = 30;
export const MESSAGES_PAGE_MAX = 50;
export const messagesQuerySchema = z.strictObject({
  before: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(MESSAGES_PAGE_MAX).default(MESSAGES_PAGE_DEFAULT),
});

// GET /api/attachments/:id?preview=1
export const attachmentQuerySchema = z.strictObject({ preview: z.literal('1').optional() });

// ---------- answers ----------

// Why a conversation is read-only (canSendMessage). The frontend translates `chat.readOnly.<reason>`.
export const CANNOT_SEND_REASONS = [
  'LISTING_REMOVED',
  'OTHER_USER_DELETED',
  'OTHER_USER_BANNED',
  'BLOCKED',
] as const;
export type CannotSendReason = (typeof CANNOT_SEND_REASONS)[number];

export interface CanSendDto {
  canSend: boolean;
  reason?: CannotSendReason;
}

export interface AttachmentDto {
  id: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
  deleted: boolean;
  isImage: boolean;
  url: string | null; // null once deleted
  previewUrl: string | null; // images only
}

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  body: string | null; // null for a message that is only a file
  createdAt: string;
  attachment: AttachmentDto | null;
}

// One page of history: messages oldest → newest inside the page; `nextBefore` is the cursor to
// pass as `before` to load the page of older messages (null when there is nothing older).
export interface MessagesPageDto {
  items: MessageDto[];
  nextBefore: string | null;
}

export interface ConversationDto {
  id: string;
  role: 'BUYER' | 'SELLER'; // my role
  listing: {
    id: string;
    title: string;
    status: ListingStatus;
    coverThumbUrl: string | null; // null when the listing is removed (its photos are gone)
  };
  otherUser: { id: string; username: string; avatarUrl: string | null; deleted: boolean };
  lastMessage: {
    senderId: string;
    body: string | null;
    hasAttachment: boolean;
    createdAt: string;
  } | null;
  lastMessageAt: string;
  unreadCount: number;
  canSend: boolean;
  cannotSendReason: CannotSendReason | null;
}
