import type {
  AttachmentDto,
  CanSendDto,
  ConversationDto,
  ListingStatus,
  MessageDto,
} from '@jotia/shared';
import { publicFileUrl } from '../../lib/urls';

// Mapping functions: database rows → what the API sends (never the raw row: no storagePath,
// no previewPath, no deletedAt of users, no e-mail).

interface AttachmentRow {
  id: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
  previewPath: string | null;
  deletedAt: Date | null;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  senderId: string;
  body: string | null;
  createdAt: Date;
  attachment: AttachmentRow | null;
}

export function toAttachmentDto(row: AttachmentRow): AttachmentDto {
  const deleted = row.deletedAt !== null;
  const isImage = row.mimeType.startsWith('image/');
  return {
    id: row.id,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    originalName: row.originalName,
    deleted,
    isImage,
    url: deleted ? null : `/api/attachments/${row.id}`,
    previewUrl:
      !deleted && isImage && row.previewPath ? `/api/attachments/${row.id}?preview=1` : null,
  };
}

export function toMessageDto(row: MessageRow): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    attachment: row.attachment ? toAttachmentDto(row.attachment) : null,
  };
}

export interface ConversationRow {
  id: string;
  lastMessageAt: Date;
  listing: {
    id: string;
    title: string;
    status: ListingStatus;
    photos: { thumbPath: string }[]; // at most the first one
  };
  other: { id: string; username: string; avatarPath: string | null; deletedAt: Date | null };
  role: 'BUYER' | 'SELLER';
  lastMessage: {
    senderId: string;
    body: string | null;
    hasAttachment: boolean;
    createdAt: Date;
  } | null;
  unreadCount: number;
  verdict: CanSendDto;
}

export function toConversationDto(row: ConversationRow): ConversationDto {
  const deleted = row.other.deletedAt !== null;
  return {
    id: row.id,
    role: row.role,
    listing: {
      id: row.listing.id,
      title: row.listing.title,
      status: row.listing.status,
      // A removed listing has no photos any more (files deleted with it).
      coverThumbUrl:
        row.listing.status === 'REMOVED' ? null : publicFileUrl(row.listing.photos[0]?.thumbPath),
    },
    otherUser: {
      id: row.other.id,
      username: row.other.username,
      avatarUrl: deleted ? null : publicFileUrl(row.other.avatarPath),
      deleted,
    },
    lastMessage: row.lastMessage
      ? {
          senderId: row.lastMessage.senderId,
          body: row.lastMessage.body,
          hasAttachment: row.lastMessage.hasAttachment,
          createdAt: row.lastMessage.createdAt.toISOString(),
        }
      : null,
    lastMessageAt: row.lastMessageAt.toISOString(),
    unreadCount: row.unreadCount,
    canSend: row.verdict.canSend,
    cannotSendReason: row.verdict.reason ?? null,
  };
}

// The multipart parser reads file names as latin1, but browsers send UTF-8 ("é" arrives as "Ã©").
// Re-read the bytes as UTF-8; if that is not valid UTF-8 the name was already fine, keep it.
function fixEncoding(name: string): string {
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\ufffd') ? name : decoded;
}

// File name shown to the user: no path, no control characters, at most 255 characters.
export function sanitizeFileName(raw: string): string {
  const base = fixEncoding(raw).split(/[\\/]/).pop() ?? '';
  const visible = [...base].filter((c) => {
    const code = c.codePointAt(0) ?? 0;
    return code > 31 && code !== 127 && c !== '"';
  });
  const clean = visible.join('').trim().slice(0, 255);
  return clean === '' || clean === '.' || clean === '..' ? 'file' : clean;
}

// Content-Disposition header value: an ASCII fallback + the real UTF-8 name (RFC 6266 / 5987).
export function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/[\\"%;]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
