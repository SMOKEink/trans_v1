import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { ConversationDto, MessageDto, MessagesPageDto } from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';
import { uploadWithProgress } from '../../lib/upload';

// Calls to /api/conversations/* and /api/attachments/* (one small function per route), the
// query keys, and the two small functions that patch the cached history.
// Every key starts with "chat": invalidating ['chat'] refreshes everything at once.

export const CHAT_ROOT = ['chat'] as const;
export const inboxKey = ['chat', 'inbox'] as const;
export const unreadKey = ['chat', 'unread'] as const;
export const conversationKey = (id: string) => ['chat', 'conversation', id] as const;
export const messagesKey = (id: string) => ['chat', 'messages', id] as const;

export const MESSAGES_PAGE_SIZE = 30;
// What the "attach" button accepts (the server checks the real type again).
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const fetchInbox = () => api<{ items: ConversationDto[] }>('/conversations');
export const fetchUnreadCount = () => api<{ count: number }>('/conversations/unread-count');
export const fetchConversation = (id: string) => api<ConversationDto>(`/conversations/${id}`);
export const fetchMessages = (id: string, before?: string) =>
  api<MessagesPageDto>(
    `/conversations/${id}/messages${toQueryString({ limit: MESSAGES_PAGE_SIZE, before })}`,
  );

export const startConversation = (listingId: string) =>
  api<ConversationDto>('/conversations', { method: 'POST', body: { listingId } });
export const sendMessage = (id: string, body: string) =>
  api<MessageDto>(`/conversations/${id}/messages`, { method: 'POST', body: { body } });
export const markRead = (id: string) => api<void>(`/conversations/${id}/read`, { method: 'POST' });
export const hideConversation = (id: string) =>
  api<void>(`/conversations/${id}`, { method: 'DELETE' });
export const deleteAttachment = (attachmentId: string) =>
  api<void>(`/attachments/${attachmentId}`, { method: 'DELETE' });

// Upload = message: one request, with the progress reported.
export function uploadAttachment(
  id: string,
  file: File,
  options: { onProgress: (percent: number) => void; signal?: AbortSignal },
) {
  const form = new FormData();
  form.append('file', file);
  return uploadWithProgress<MessageDto>(`/conversations/${id}/attachments`, form, options);
}

// ---------- the cached history ----------
// The history is an infinite query: pages[0] = the NEWEST page, each next page is older, and
// inside a page the messages go oldest → newest. Display order = pages reversed, then flattened.

export type MessagesData = InfiniteData<MessagesPageDto, unknown>;

export const flattenMessages = (data: MessagesData | undefined): MessageDto[] =>
  data ? [...data.pages].reverse().flatMap((page) => page.items) : [];

// A new message arrives (my own send, or pushed live): add it at the end of the newest page,
// unless we already have it (the same message can come from the HTTP answer AND the live push).
export function insertMessage(data: MessagesData | undefined, message: MessageDto) {
  if (!data || data.pages.length === 0) return data;
  if (flattenMessages(data).some((m) => m.id === message.id)) return data;
  const [newest, ...older] = data.pages;
  if (!newest) return data;
  return { ...data, pages: [{ ...newest, items: [...newest.items, message] }, ...older] };
}

// A message changed (its file was deleted): replace it where it is.
export function patchMessage(data: MessagesData | undefined, message: MessageDto) {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((m) => (m.id === message.id ? message : m)),
    })),
  };
}

export function addToCache(queryClient: QueryClient, message: MessageDto) {
  queryClient.setQueryData<MessagesData>(messagesKey(message.conversationId), (old) =>
    insertMessage(old, message),
  );
}

export function patchInCache(queryClient: QueryClient, message: MessageDto) {
  queryClient.setQueryData<MessagesData>(messagesKey(message.conversationId), (old) =>
    patchMessage(old, message),
  );
}
