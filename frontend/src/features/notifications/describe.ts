import type { TFunction } from 'i18next';
import type { NotificationDto, NotificationType } from '@jotia/shared';
import { formatPrice, isolate } from '../../lib/format';

// A stored notification is only data: type + data + actor. THIS file turns it into a sentence in
// the user's language (notifications.<TYPE>) and into the page where a click should go.

type Data = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

// The sentence. A deleted actor is shown as "Deleted user"; no actor (system) as "Someone".
export function notificationText(
  t: TFunction,
  language: string,
  notification: NotificationDto,
): string {
  const data = notification.data as Data;
  const { actor } = notification;
  const actorName = actor ? (actor.deleted ? t('notifications.deletedUser') : actor.username) : '';
  const params: Record<string, unknown> = {
    actor: actorName || t('notifications.someone'),
    title: isolate(text(data.listingTitle), language),
    oldPrice: typeof data.oldPrice === 'number' ? formatPrice(data.oldPrice, language) : '',
    newPrice: typeof data.newPrice === 'number' ? formatPrice(data.newPrice, language) : '',
    stars: data.stars,
    name: isolate(text(data.name), language),
    role: t(`notifications.roles.${text(data.role)}`, { defaultValue: text(data.role) }),
    fields: Array.isArray(data.fields)
      ? data.fields
          .map((f) => t(`notifications.fields.${text(f)}`, { defaultValue: text(f) }))
          .join(', ')
      : '',
    browser: text(data.userAgent) || t('notifications.unknownBrowser'),
  };
  // Only NEW_MESSAGES has plural forms. A count of 0 (read meanwhile) is still shown as "1 new message".
  if (notification.type === 'NEW_MESSAGES') params.count = Math.max(notification.count ?? 1, 1);
  let sentence = t(`notifications.${notification.type}`, params) as string;
  if (notification.type === 'LISTING_REMOVED_BY_MODERATOR' && text(data.reason)) {
    sentence += ` ${t('notifications.reason', { reason: isolate(text(data.reason), language) })}`;
  }
  return sentence;
}

// Where a click goes. null = nowhere to go (the listing is gone, the report is handled…): the
// click only marks it as read.
export function notificationTarget(notification: NotificationDto): string | null {
  const data = notification.data as Data;
  const listing = text(data.listingId);
  const conversation = text(data.conversationId);
  const targets: Record<NotificationType, string | null> = {
    LISTING_CREATED: `/listings/${listing}`,
    LISTING_PRICE_CHANGED: `/listings/${listing}`,
    LISTING_RESERVED: `/listings/${listing}`,
    LISTING_AVAILABLE_AGAIN: `/listings/${listing}`,
    LISTING_SOLD: `/listings/${listing}`,
    LISTING_REMOVED: null, // a removed listing is a 404 page for everybody but its seller
    LISTING_SOLD_TO_YOU: `/listings/${listing}`,
    LISTING_REMOVED_BY_MODERATOR: `/listings/${listing}`, // the seller can still open it
    NEW_MESSAGES: `/messages/${conversation}`,
    CHAT_FILE_DELETED: `/messages/${conversation}`,
    FRIEND_REQUEST_RECEIVED: '/friends',
    FRIEND_REQUEST_ACCEPTED:
      notification.actor && !notification.actor.deleted
        ? `/u/${notification.actor.username}`
        : '/friends',
    FRIEND_REMOVED: '/friends',
    RATING_RECEIVED: `/listings/${listing}`,
    REPORT_CREATED: '/mod/reports',
    REPORT_HANDLED: null,
    ROLE_CHANGED: '/settings/profile',
    PROFILE_EDITED_BY_STAFF: '/settings/profile',
    TWO_FACTOR_ENABLED: '/settings/security',
    TWO_FACTOR_DISABLED: '/settings/security',
    TWO_FACTOR_RESET_BY_ADMIN: '/settings/security',
    API_KEY_CREATED: '/settings/api-keys',
    API_KEY_REVOKED: '/settings/api-keys',
    NEW_LOGIN: '/settings/security',
  };
  return targets[notification.type] ?? null;
}
