import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto, FriendsListDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { SocketProvider } from '../src/lib/socket-provider';
import { useSocketEvent } from '../src/lib/socket-context';
import { friendsKey } from '../src/features/friends/friends-api';
import { FriendsLive } from '../src/features/friends/FriendsLive';
import FriendsPage from '../src/features/friends/FriendsPage';

// A fake live connection: the test decides when events arrive.
const fake = vi.hoisted(() => {
  class FakeSocket {
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    connected = false;
    disconnected = 0;
    on(event: string, fn: (...args: unknown[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(fn);
    }
    off(event: string, fn: (...args: unknown[]) => void) {
      this.listeners.get(event)?.delete(fn);
    }
    connect() {
      this.connected = true;
    }
    disconnect() {
      this.connected = false;
      this.disconnected += 1;
    }
    receive(event: string, ...args: unknown[]) {
      for (const fn of this.listeners.get(event) ?? []) fn(...args);
    }
    count(event: string) {
      return this.listeners.get(event)?.size ?? 0;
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

afterEach(async () => {
  cleanup();
  fake.sockets.length = 0;
  await changeLanguage('en');
});

const me: CurrentUserDto = {
  id: 'u1',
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

const list: FriendsListDto = {
  friends: [
    {
      user: { id: 'u2', username: 'youssef', avatarUrl: null },
      online: true,
      since: '2026-02-01T00:00:00Z',
    },
    {
      user: { id: 'u3', username: 'salma', avatarUrl: null },
      online: false,
      since: '2026-02-02T00:00:00Z',
    },
  ],
  incoming: [
    { user: { id: 'u4', username: 'omar', avatarUrl: null }, createdAt: '2026-03-01T00:00:00Z' },
  ],
  outgoing: [],
};

function makeClient(current: CurrentUserDto | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(CURRENT_USER_KEY, current);
  client.setQueryData(friendsKey, list);
  return client;
}

describe('FriendsPage', () => {
  it('shows the tabs and the friends with their online state, in Arabic (right-to-left)', async () => {
    await changeLanguage('ar');
    render(
      <QueryClientProvider client={makeClient(me)}>
        <ToastProvider>
          <MemoryRouter>
            <FriendsPage />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('tab', { name: 'الأصدقاء' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'الطلبات (1)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'المحظورون' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'youssef' }).getAttribute('href')).toBe('/u/youssef');
    // The state is written as text, not only coloured.
    expect(screen.getByText('متصل')).toBeTruthy();
    expect(screen.getByText('غير متصل')).toBeTruthy();
  });
});

function Counter({ onEvent }: { onEvent: () => void }) {
  useSocketEvent('friends:changed', onEvent);
  return null;
}

describe('SocketProvider / useSocketEvent', () => {
  it('connects for a logged-in user, delivers events, and unsubscribes on unmount', async () => {
    const onEvent = vi.fn();
    const view = render(
      <QueryClientProvider client={makeClient(me)}>
        <SocketProvider>
          <Counter onEvent={onEvent} />
        </SocketProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(fake.sockets[0]?.count('friends:changed')).toBe(1));
    expect(fake.sockets[0].connected).toBe(true);
    act(() => fake.sockets[0].receive('friends:changed'));
    expect(onEvent).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(fake.sockets[0].count('friends:changed')).toBe(0);
    expect(fake.sockets[0].connected).toBe(false);
  });

  it('never connects for a guest', async () => {
    render(
      <QueryClientProvider client={makeClient(null)}>
        <SocketProvider>
          <Counter onEvent={() => undefined} />
        </SocketProvider>
      </QueryClientProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.sockets).toHaveLength(0);
  });

  it('closes the connection when the user logs out', async () => {
    const client = makeClient(me);
    render(
      <QueryClientProvider client={client}>
        <SocketProvider>
          <Counter onEvent={() => undefined} />
        </SocketProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(fake.sockets[0]?.connected).toBe(true));
    act(() => client.setQueryData(CURRENT_USER_KEY, null));
    await waitFor(() => expect(fake.sockets[0].connected).toBe(false));
  });

  it('presence:update patches the cached friends list (no request)', async () => {
    const client = makeClient(me);
    render(
      <QueryClientProvider client={client}>
        <SocketProvider>
          <FriendsLive />
        </SocketProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(fake.sockets[0]?.count('presence:update')).toBe(1));
    act(() => fake.sockets[0].receive('presence:update', { userId: 'u3', online: true }));
    const data = client.getQueryData<FriendsListDto>(friendsKey)!;
    expect(data.friends.map((f) => [f.user.id, f.online])).toEqual([
      ['u2', true],
      ['u3', true],
    ]);
  });
});
