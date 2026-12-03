import { z } from './zod';

// Stored notification types (design §8 table). A notification = type + data + actor, never text:
// the frontend builds the sentence in the user's language (notifications.<TYPE>).
// `data` only holds non-personal copies (e.g. the listing title at that moment).

const listingData = z.strictObject({ listingId: z.uuid(), listingTitle: z.string() });

export const notificationDataSchemas = {
  // Listings (recipients: seller's friends / favoriters + chatters)
  LISTING_CREATED: listingData,
  LISTING_PRICE_CHANGED: listingData.extend({
    oldPrice: z.number().int(),
    newPrice: z.number().int(),
  }),
  LISTING_RESERVED: listingData,
  LISTING_AVAILABLE_AGAIN: listingData,
  LISTING_SOLD: listingData,
  LISTING_REMOVED: listingData,
  LISTING_SOLD_TO_YOU: listingData,
  LISTING_REMOVED_BY_MODERATOR: listingData.extend({ reason: z.string().optional() }),
  // Chat
  NEW_MESSAGES: z.strictObject({
    conversationId: z.uuid(),
    listingId: z.uuid(),
    listingTitle: z.string(),
  }),
  CHAT_FILE_DELETED: z.strictObject({ conversationId: z.uuid(), listingTitle: z.string() }),
  // Friends
  FRIEND_REQUEST_RECEIVED: z.strictObject({}),
  FRIEND_REQUEST_ACCEPTED: z.strictObject({}),
  FRIEND_REMOVED: z.strictObject({}),
  // Ratings
  RATING_RECEIVED: listingData.extend({ stars: z.number().int().min(1).max(5) }),
  // Moderation
  REPORT_CREATED: z.strictObject({ reportId: z.uuid() }),
  REPORT_HANDLED: z.strictObject({ reportId: z.uuid() }),
  ROLE_CHANGED: z.strictObject({ role: z.enum(['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN']) }),
  PROFILE_EDITED_BY_STAFF: z.strictObject({ fields: z.array(z.string()) }),
  // Security alerts
  TWO_FACTOR_ENABLED: z.strictObject({}),
  TWO_FACTOR_DISABLED: z.strictObject({}),
  TWO_FACTOR_RESET_BY_ADMIN: z.strictObject({}),
  API_KEY_CREATED: z.strictObject({ name: z.string() }),
  API_KEY_REVOKED: z.strictObject({ name: z.string() }),
  NEW_LOGIN: z.strictObject({ userAgent: z.string().optional() }),
} as const;

export type NotificationType = keyof typeof notificationDataSchemas;
export const NOTIFICATION_TYPES = Object.keys(notificationDataSchemas) as NotificationType[];
export type NotificationData<T extends NotificationType> = z.infer<
  (typeof notificationDataSchemas)[T]
>;

// What the API returns for one notification.
export interface NotificationDto {
  id: string;
  type: NotificationType;
  data: Record<string, unknown>;
  actor: { id: string; username: string; avatarUrl: string | null; deleted: boolean } | null;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
  count?: number; // e.g. unread messages of the grouped conversation
}
