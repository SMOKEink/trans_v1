import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ConversationDto, CurrentUserDto, MessageDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { SocketProvider } from '../src/lib/socket-provider';
import * as chatApi from '../src/features/chat/chat-api';
import { insertMessage, patchMessage } from '../src/features/chat/chat-api';
import { Composer } from '../src/features/chat/Composer';
import { ThreadView } from '../src/features/chat/ThreadView';
import { UnreadBadge } from '../src/features/chat/UnreadBadge';

// A fake live connection: the test decides when events arrive (same idea as friends.test.tsx).
const fake = vi.hoisted(() => {
  class FakeSocket {
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    on(event: string, fn: (...args: unknown[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(fn);
    }
    off(event: string, fn: (...args: unknown[]) => void) {
      this.listeners.get(event)?.delete(fn);
    }
    connect() {}
    disconnect() {}
    receive(event: string, ...args: unknown[]) {
      for (const fn of this.listeners.get(event) ?? []) fn(...args);
    }
  }
  return { FakeSocket, sockets: [] as InstanceType<typeof FakeSocket>[] };
});
vi.mock('../src/lib/socket', () => ({
  createSocket: () => {
    const socket = new fake.FakeSocket();
    fake.sockets.push(socket);
    return socket;
  },
}));

// The network layer of the chat: every call is a spy the tests control.
vi.mock('../src/features/chat/chat-api', async (importOriginal) => {
  const original = await importOriginal<typeof chatApi>();
  return {
    ...original,
    fetchConversation: vi.fn(),
    fetchMessages: vi.fn(),
    markRead: vi.fn(async () => undefined),
    sendMessage: vi.fn(),
    uploadAttachment: vi.fn(),
    deleteAttachment: vi.fn(),
  };
});
const mocked = vi.mocked(chatApi);

const me: CurrentUserDto = {
  id: 'me',
  username: 'kenza',
  email: 'k@example.com',
  authProvider: 'EMAIL',
  role: 'USER',
  language: 'EN',
  bio: '',
  avatarUrl: null,
  twoFactorEnabled: false,
  createdAt: '2026-01-01T00:00:00Z',
};

const conversation = (overrides: Partial<ConversationDto> = {}): ConversationDto => ({
  id: 'c1',
  role: 'BUYER',
  listing: { id: 'l1', title: 'Samsung A52', status: 'AVAILABLE', coverThumbUrl: null },
  otherUser: { id: 'u2', username: 'youssef', avatarUrl: null, deleted: false },
  lastMessage: null,
  lastMessageAt: '2026-12-01T10:00:00Z',
  unreadCount: 0,
  canSend: true,
  cannotSendReason: null,
  ...overrides,
});

const message = (id: string, senderId: string, body: string | null, extra = {}): MessageDto => ({
  id,
  conversationId: 'c1',
  senderId,
  body,
  createdAt: `2026-12-01T10:0${id.length}:00Z`,
  attachment: null,
  ...extra,
});

function renderThread() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(CURRENT_USER_KEY, me);
  render(
    <QueryClientProvider client={client}>
      <SocketProvider>
        <ToastProvider>
          <MemoryRouter>
            <ThreadView id="c1" meId="me" />
          </MemoryRouter>
        </ToastProvider>
      </SocketProvider>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.markRead.mockResolvedValue(undefined);
});
afterEach(async () => {
  cleanup();
  fake.sockets.length = 0;
  await changeLanguage('en');
});

describe('ThreadView', () => {
  it('puts my messages at the END side and theirs at the START side', async () => {
    mocked.fetchConversation.mockResolvedValue(conversation());
    mocked.fetchMessages.mockResolvedValue({
      items: [message('a', 'u2', 'Salam, still available?'), message('bb', 'me', 'Yes!')],
      nextBefore: null,
    });
    renderThread();
    const theirs = await screen.findByText('Salam, still available?');
    const mine = screen.getByText('Yes!');
    expect(mine.closest('li')?.className).toContain('justify-end');
    expect(theirs.closest('li')?.className).toContain('justify-start');
    expect(mine.closest('[data-mine]')?.getAttribute('data-mine')).toBe('true');
    expect(theirs.closest('[data-mine]')?.getAttribute('data-mine')).toBe('false');
    // user text keeps its line breaks and is plain text
    expect(mine.className).toContain('whitespace-pre-wrap');
  });

  it('shows the read-only banner with the reason, in Arabic, and disables the composer', async () => {
    await changeLanguage('ar');
    mocked.fetchConversation.mockResolvedValue(
      conversation({
        canSend: false,
        cannotSendReason: 'LISTING_REMOVED',
        listing: { id: 'l1', title: 'Samsung A52', status: 'REMOVED', coverThumbUrl: null },
      }),
    );
    mocked.fetchMessages.mockResolvedValue({
      items: [message('a', 'u2', 'hello')],
      nextBefore: null,
    });
    renderThread();
    const banner = await screen.findByText(/تمت إزالة هذا الإعلان/);
    expect(banner.getAttribute('role')).toBe('status');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(true);
    // title still shown, with the Removed badge (not a link to the 404 page)
    expect(screen.getByText('Samsung A52')).toBeTruthy();
    expect(screen.getByText('محذوف')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Samsung A52' })).toBeNull();
  });

  it('shows "Deleted user" for an anonymized account', async () => {
    mocked.fetchConversation.mockResolvedValue(
      conversation({
        otherUser: { id: 'u2', username: 'deleted_123', avatarUrl: null, deleted: true },
        canSend: false,
        cannotSendReason: 'OTHER_USER_DELETED',
      }),
    );
    mocked.fetchMessages.mockResolvedValue({ items: [], nextBefore: null });
    renderThread();
    expect(await screen.findByText('Deleted user')).toBeTruthy();
    expect(screen.queryByText('deleted_123')).toBeNull();
  });

  it('a live message:new is appended once; the same message pushed twice is ignored', async () => {
    mocked.fetchConversation.mockResolvedValue(conversation());
    mocked.fetchMessages.mockResolvedValue({
      items: [message('a', 'u2', 'first')],
      nextBefore: null,
    });
    renderThread();
    await screen.findByText('first');
    await waitFor(() => expect(fake.sockets).toHaveLength(1));
    await waitFor(() =>
      expect(fake.sockets[0]?.listeners.get('message:new')?.size).toBeGreaterThan(0),
    );

    const pushed = message('bb', 'u2', 'pushed live');
    act(() => fake.sockets[0]!.receive('message:new', { conversationId: 'c1', message: pushed }));
    act(() => fake.sockets[0]!.receive('message:new', { conversationId: 'c1', message: pushed }));
    expect(await screen.findAllByText('pushed live')).toHaveLength(1);
    // a message of another conversation is not shown here
    act(() =>
      fake.sockets[0]!.receive('message:new', {
        conversationId: 'other',
        message: { ...message('ccc', 'u2', 'elsewhere'), conversationId: 'other' },
      }),
    );
    expect(screen.queryByText('elsewhere')).toBeNull();
  });

  it('message:updated turns a file into "File deleted"', async () => {
    const attachment = {
      id: 'att1',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      originalName: 'facture.pdf',
      deleted: false,
      isImage: false,
      url: '/api/attachments/att1',
      previewUrl: null,
    };
    mocked.fetchConversation.mockResolvedValue(conversation());
    mocked.fetchMessages.mockResolvedValue({
      items: [message('a', 'u2', null, { attachment })],
      nextBefore: null,
    });
    renderThread();
    const link = await screen.findByRole('link', { name: 'Open the PDF facture.pdf' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    await waitFor(() =>
      expect(fake.sockets[0]?.listeners.get('message:updated')?.size).toBeGreaterThan(0),
    );
    act(() =>
      fake.sockets[0]!.receive('message:updated', {
        conversationId: 'c1',
        message: {
          ...message('a', 'u2', null),
          attachment: { ...attachment, deleted: true, url: null },
        },
      }),
    );
    expect(await screen.findByText('File deleted')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /facture/ })).toBeNull();
  });

  it('an image message shows the lazy preview, linking to the full picture; only I can delete my file', async () => {
    const attachment = {
      id: 'att2',
      mimeType: 'image/webp',
      sizeBytes: 5000,
      originalName: 'phone.png',
      deleted: false,
      isImage: true,
      url: '/api/attachments/att2',
      previewUrl: '/api/attachments/att2?preview=1',
    };
    mocked.fetchConversation.mockResolvedValue(conversation());
    mocked.fetchMessages.mockResolvedValue({
      items: [
        message('a', 'u2', null, { attachment }),
        message('bb', 'me', null, {
          attachment: { ...attachment, id: 'att3', originalName: 'mine.png' },
        }),
      ],
      nextBefore: null,
    });
    renderThread();
    const img = (await screen.findByAltText('phone.png')) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/attachments/att2?preview=1');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.closest('a')?.getAttribute('href')).toBe('/api/attachments/att2');
    // exactly one "delete" button: on MY file
    expect(screen.getAllByRole('button', { name: 'Delete this file' })).toHaveLength(1);
  });

  it('"Load older messages" fetches the previous page with the cursor', async () => {
    mocked.fetchConversation.mockResolvedValue(conversation());
    mocked.fetchMessages.mockImplementation(async (_id, before) =>
      before
        ? { items: [message('old', 'u2', 'an old one')], nextBefore: null }
        : { items: [message('new', 'me', 'a new one')], nextBefore: 'cursor-1' },
    );
    renderThread();
    fireEvent.click(await screen.findByRole('button', { name: 'Load older messages' }));
    await screen.findByText('an old one');
    expect(mocked.fetchMessages).toHaveBeenLastCalledWith('c1', 'cursor-1');
    const texts = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(texts[0]).toContain('an old one'); // older first
    expect(texts[1]).toContain('a new one');
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });

  it('opening a conversation with unread messages marks it read', async () => {
    mocked.fetchConversation.mockResolvedValue(conversation({ unreadCount: 3 }));
    mocked.fetchMessages.mockResolvedValue({ items: [message('a', 'u2', 'hi')], nextBefore: null });
    renderThread();
    await waitFor(() => expect(mocked.markRead).toHaveBeenCalledWith('c1'));
  });
});

describe('Composer', () => {
  function renderComposer(canSend = true) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <Composer conversationId="c1" canSend={canSend} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    return screen.getByRole('textbox') as HTMLTextAreaElement;
  }

  it('Enter sends the trimmed text; Shift+Enter does not send (new line)', async () => {
    mocked.sendMessage.mockResolvedValue(message('x', 'me', 'hello'));
    const box = renderComposer();
    fireEvent.change(box, { target: { value: '  hello  ' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(mocked.sendMessage).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(mocked.sendMessage).toHaveBeenCalledWith('c1', 'hello'));
    await waitFor(() => expect(box.value).toBe(''));
  });

  it('does not send an empty or whitespace-only message', () => {
    const box = renderComposer();
    fireEvent.change(box, { target: { value: '   ' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(mocked.sendMessage).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the counter and blocks sending above 2000 characters', () => {
    const box = renderComposer();
    fireEvent.change(box, { target: { value: 'x'.repeat(2001) } });
    expect(screen.getByText('2001 / 2000')).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(mocked.sendMessage).not.toHaveBeenCalled();
  });

  it('read-only: textarea, attach and send are disabled', () => {
    const box = renderComposer(false);
    expect(box.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('refuses a file over 5 MB or of a wrong type BEFORE uploading', async () => {
    renderComposer();
    const input = screen.getByTestId('file-input');
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText('This file is larger than 5 MB.')).toBeTruthy();
    const gif = new File(['GIF89a'], 'a.gif', { type: 'image/gif' });
    fireEvent.change(input, { target: { files: [gif] } });
    expect(await screen.findByText('Only JPEG, PNG, WebP and PDF files can be sent.')).toBeTruthy();
    expect(mocked.uploadAttachment).not.toHaveBeenCalled();
  });

  it('shows the upload progress bar, then removes it when the message arrives', async () => {
    let finish: (value: MessageDto) => void = () => undefined;
    mocked.uploadAttachment.mockImplementation(
      (_id, _file, options) =>
        new Promise<MessageDto>((resolve) => {
          options.onProgress(40);
          finish = resolve;
        }),
    );
    renderComposer();
    const file = new File(['%PDF-1.4'], 'facture.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('file-input'), { target: { files: [file] } });
    const bar = await screen.findByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect(within(bar.parentElement!).getByText('Sending facture.pdf: 40%')).toBeTruthy();
    await act(async () => finish(message('m1', 'me', null)));
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  });
});

describe('cache helpers', () => {
  const page = (...items: MessageDto[]) => ({ items, nextBefore: null });
  const data = (...pages: ReturnType<typeof page>[]) => ({
    pages,
    pageParams: pages.map(() => undefined),
  });

  it('insertMessage adds at the end of the newest page and ignores duplicates', () => {
    const start = data(page(message('a', 'me', 'one')), page(message('z', 'me', 'older')));
    const once = insertMessage(start, message('bb', 'u2', 'two'));
    expect(once?.pages[0]?.items.map((m) => m.id)).toEqual(['a', 'bb']);
    expect(insertMessage(once, message('bb', 'u2', 'two'))).toBe(once);
    expect(insertMessage(undefined, message('bb', 'u2', 'two'))).toBeUndefined();
  });

  it('patchMessage replaces a message by id in any page', () => {
    const start = data(page(message('a', 'me', 'one')), page(message('z', 'me', 'older')));
    const patched = patchMessage(start, message('z', 'me', 'changed'));
    expect(patched?.pages[1]?.items[0]?.body).toBe('changed');
  });
});

describe('UnreadBadge', () => {
  it('shows nothing for 0, the number otherwise, 99+ above 99', () => {
    const { container, rerender } = render(<UnreadBadge count={0} />);
    expect(container.textContent).toBe('');
    rerender(<UnreadBadge count={3} />);
    expect(container.textContent).toBe('3');
    rerender(<UnreadBadge count={120} />);
    expect(container.textContent).toBe('99+');
  });
});
