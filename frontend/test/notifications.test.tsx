import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  NOTIFICATION_TYPES,
  type CurrentUserDto,
  type NotificationDto,
  type NotificationType,
  type Page,
} from '@jotia/shared';
import i18n, { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { formatPrice } from '../src/lib/format';
import { SocketProvider } from '../src/lib/socket-provider';
import * as api from '../src/features/notifications/notifications-api';
import { NotificationBell } from '../src/features/notifications/NotificationBell';
import { NotificationItem } from '../src/features/notifications/NotificationItem';
import NotificationsPage from '../src/features/notifications/NotificationsPage';

// A fake live connection: the test decides when events arrive (same idea as chat.test.tsx).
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

vi.mock('../src/features/notifications/notifications-api', async (importOriginal) => {
  const original = await importOriginal<typeof api>();
  return {
    ...original,
    fetchNotifications: vi.fn(),
    fetchNotificationCount: vi.fn(),
    markNotificationRead: vi.fn(async () => undefined),
    markAllNotificationsRead: vi.fn(async () => undefined),
    deleteNotification: vi.fn(async () => undefined),
  };
});
const mocked = vi.mocked(api);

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

const LISTING = '11111111-1111-4111-8111-111111111111';
const CONVERSATION = '22222222-2222-4222-8222-222222222222';

const note = (overrides: Partial<NotificationDto> = {}): NotificationDto => ({
  id: 'n1',
  type: 'LISTING_PRICE_CHANGED',
  data: { listingId: LISTING, listingTitle: 'Samsung A52', oldPrice: 1500, newPrice: 1200 },
  actor: { id: 'u2', username: 'youssef', avatarUrl: null, deleted: false },
  readAt: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: new Date().toISOString(),
  ...overrides,
});

const pageOf = (items: NotificationDto[]): Page<NotificationDto> => ({
  items,
  page: 1,
  pageSize: 8,
  total: items.length,
});

function renderWith(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(CURRENT_USER_KEY, me);
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <SocketProvider>
          <ToastProvider>
            <MemoryRouter>{children}</MemoryRouter>
          </ToastProvider>
        </SocketProvider>
      </QueryClientProvider>,
    ),
  };
}

const live = (notification: NotificationDto) =>
  act(() => fake.sockets[0]!.receive('notification:new', notification));
// The socket exists a moment before the component listens to it.
const listening = () =>
  waitFor(() => expect(fake.sockets[0]?.listeners.get('notification:new')?.size).toBe(1));

beforeEach(async () => {
  fake.sockets.length = 0;
  await changeLanguage('en');
  mocked.fetchNotificationCount.mockResolvedValue({ count: 3 });
  mocked.fetchNotifications.mockResolvedValue(pageOf([note()]));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('NotificationBell counter', () => {
  it('shows the unread count in its accessible name and caps it at 99+', async () => {
    renderWith(<NotificationBell />);
    expect(await screen.findByRole('button', { name: '3 unread notifications' })).toBeTruthy();
    cleanup();
    mocked.fetchNotificationCount.mockResolvedValue({ count: 250 });
    renderWith(<NotificationBell />);
    const big = await screen.findByRole('button', { name: 'More than 99 unread notifications' });
    expect(within(big).getByText('99+')).toBeTruthy();
  });

  it('shows no number when everything is read', async () => {
    mocked.fetchNotificationCount.mockResolvedValue({ count: 0 });
    renderWith(<NotificationBell />);
    const bell = await screen.findByRole('button', { name: 'Notifications' });
    expect(bell.textContent).toBe('');
  });

  it('a live notification refreshes the counter, with no pop-up', async () => {
    const { client } = renderWith(<NotificationBell />);
    await screen.findByRole('button', { name: '3 unread notifications' });
    await listening();
    mocked.fetchNotificationCount.mockResolvedValue({ count: 4 });
    live(note({ id: 'n-new' }));
    expect(await screen.findByRole('button', { name: '4 unread notifications' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(client.getQueryData(api.countKey)).toEqual({ count: 4 });
  });

  it('the same id arriving again moves to the top and counts once; read → unread counts again', async () => {
    renderWith(<NotificationBell />);
    await screen.findByRole('button', { name: '3 unread notifications' });
    fireEvent.click(screen.getByRole('button', { name: '3 unread notifications' }));
    await screen.findByText(/Samsung A52/);
    await listening();

    // A second, different notification, then the FIRST id again (grouped: updated by the server).
    live(
      note({ id: 'n2', type: 'LISTING_SOLD', data: { listingId: LISTING, listingTitle: 'Bike' } }),
    );
    live(
      note({
        id: 'n1',
        data: { listingId: LISTING, listingTitle: 'Samsung A52', oldPrice: 1200, newPrice: 1000 },
      }),
    );
    // (the query cache tells React one tick later, hence waitFor)
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2)); // no duplicate
    const items = screen.getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('1,000'); // n1 moved to the top with its new data
    expect(items[1]!.textContent).toContain('Bike');
  });

  it('a notification that was READ and arrives again unread adds one to the counter', async () => {
    mocked.fetchNotifications.mockResolvedValue(pageOf([note({ readAt: '2026-12-01T11:00:00Z' })]));
    mocked.fetchNotificationCount.mockResolvedValue({ count: 0 });
    renderWith(<NotificationBell />);
    await listening();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    await screen.findByText(/Samsung A52/);
    live(note({ readAt: null }));
    expect(await screen.findByRole('button', { name: '1 unread notification' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('NotificationBell panel', () => {
  it('opens a small panel, Escape closes it and gives the focus back to the bell', async () => {
    renderWith(<NotificationBell />);
    const bell = await screen.findByRole('button', { name: '3 unread notifications' });
    fireEvent.click(bell);
    expect(bell.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('link', { name: 'See all notifications' })).toBeTruthy();
    const link = await screen.findByRole('link', { name: /Samsung A52/ });
    expect(link.getAttribute('href')).toBe(`/listings/${LISTING}`);
    link.focus();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(screen.queryByRole('link', { name: 'See all notifications' })).toBeNull();
    expect(document.activeElement).toBe(bell);
  });

  it('clicking a notification marks it read and the counter goes down', async () => {
    renderWith(<NotificationBell />);
    fireEvent.click(await screen.findByRole('button', { name: '3 unread notifications' }));
    mocked.fetchNotificationCount.mockResolvedValue({ count: 2 }); // what the server will say
    fireEvent.click(await screen.findByRole('link', { name: /Samsung A52/ }));
    await waitFor(() => expect(mocked.markNotificationRead).toHaveBeenCalledWith('n1'));
    expect(await screen.findByRole('button', { name: '2 unread notifications' })).toBeTruthy();
  });
});

describe('NotificationsPage', () => {
  it('"Mark all as read" updates the counter and shows a toast', async () => {
    mocked.fetchNotifications.mockResolvedValue(
      pageOf([note(), note({ id: 'n2', type: 'NEW_LOGIN', data: {}, actor: null })]),
    );
    renderWith(<NotificationsPage />);
    const button = await screen.findByRole('button', { name: 'Mark all as read' });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    mocked.fetchNotificationCount.mockResolvedValue({ count: 0 });
    mocked.fetchNotifications.mockResolvedValue(
      pageOf([
        note({ readAt: 'x' }),
        note({ id: 'n2', type: 'NEW_LOGIN', data: {}, actor: null, readAt: 'x' }),
      ]),
    );
    fireEvent.click(button);
    await waitFor(() => expect(mocked.markAllNotificationsRead).toHaveBeenCalled());
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true));
    expect(await screen.findByText('All notifications marked as read.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as read' })).toBeNull();
  });

  it('delete asks the server and confirms with a toast; empty list shows the empty state', async () => {
    mocked.fetchNotifications.mockResolvedValue(pageOf([note()]));
    renderWith(<NotificationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mocked.deleteNotification).toHaveBeenCalledWith('n1'));
    expect(await screen.findByText('Notification deleted.')).toBeTruthy();
    cleanup();
    mocked.fetchNotifications.mockResolvedValue(pageOf([]));
    renderWith(<NotificationsPage />);
    expect(await screen.findByText('No notifications yet')).toBeTruthy();
  });
});

describe('notification sentences', () => {
  const renderItem = (notification: NotificationDto) =>
    render(
      <MemoryRouter>
        <ul>
          <NotificationItem
            notification={notification}
            onOpen={() => undefined}
            onMarkRead={() => undefined}
            onDelete={() => undefined}
          />
        </ul>
      </MemoryRouter>,
    );

  it('Arabic: price change with both prices formatted, plural message count, Deleted user', async () => {
    await changeLanguage('ar');
    renderItem(note());
    // textContent keeps the exact characters (direction marks, no-break spaces) of Intl.
    expect(document.body.textContent).toContain(formatPrice(1500, 'ar'));
    expect(document.body.textContent).toContain(formatPrice(1200, 'ar'));
    cleanup();

    const messages = (count: number) =>
      note({
        type: 'NEW_MESSAGES',
        data: { conversationId: CONVERSATION, listingId: LISTING, listingTitle: 'دراجة' },
        count,
        actor: { id: 'u2', username: 'youssef', avatarUrl: null, deleted: false },
      });
    // The title is wrapped in Unicode isolates (isolate() in lib/format.ts).
    renderItem(messages(2));
    expect(screen.getByText(/رسالتان جديدتان من youssef بخصوص «\u2068دراجة\u2069»/)).toBeTruthy();
    cleanup();
    renderItem(messages(5));
    expect(screen.getByText(/5 رسائل جديدة من youssef/)).toBeTruthy();
    cleanup();

    renderItem(
      note({
        type: 'FRIEND_REQUEST_RECEIVED',
        data: {},
        actor: { id: 'gone', username: '', avatarUrl: null, deleted: true },
      }),
    );
    expect(screen.getByText('أرسل لك مستخدم محذوف طلب صداقة.')).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('English: "3 new messages", the moderator reason, and links to the right page', () => {
    renderItem(
      note({
        type: 'NEW_MESSAGES',
        data: { conversationId: CONVERSATION, listingId: LISTING, listingTitle: 'Bike' },
        count: 3,
      }),
    );
    expect(screen.getByText(/3 new messages from youssef about “Bike”/)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe(`/messages/${CONVERSATION}`);
    cleanup();
    renderItem(
      note({
        type: 'LISTING_REMOVED_BY_MODERATOR',
        data: { listingId: LISTING, listingTitle: 'Bike', reason: 'Forbidden item' },
        actor: null,
      }),
    );
    expect(screen.getByText(/removed by a moderator\. Reason: Forbidden item/)).toBeTruthy();
  });

  it('every notification type has a sentence in en, fr and ar (no raw key shown)', () => {
    for (const language of ['en', 'fr', 'ar']) {
      for (const type of NOTIFICATION_TYPES as NotificationType[]) {
        const key = `notifications.${type}`;
        const exists =
          i18n.exists(key, { lng: language }) || i18n.exists(`${key}_other`, { lng: language });
        expect(exists, `${language} ${key}`).toBe(true);
      }
    }
  });
});
