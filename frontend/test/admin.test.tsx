import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminUserDetailDto, AdminUserFlagsDto, CurrentUserDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import AdminUserPage from '../src/features/admin/AdminUserPage';
import AdminUsersPage from '../src/features/admin/AdminUsersPage';
import { DeleteAccountSection } from '../src/features/account/DeleteAccountSection';

// jsdom does not implement the native <dialog> methods: a minimal stand-in (open attribute only).
HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open');
};

const me = (overrides: Partial<CurrentUserDto> = {}): CurrentUserDto => ({
  id: 'u1',
  username: 'kenza',
  email: 'k@example.com',
  authProvider: 'EMAIL',
  role: 'ADMIN',
  language: 'EN',
  bio: '',
  avatarUrl: null,
  twoFactorEnabled: false,
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const noFlags: AdminUserFlagsDto = {
  canEdit: false,
  canBan: false,
  canUnban: false,
  canChangeRole: false,
  canDelete: false,
  allowedRoles: [],
};

const detail = (flags: Partial<AdminUserFlagsDto>): AdminUserDetailDto => ({
  id: '11111111-1111-4111-8111-111111111111',
  username: 'yassine',
  email: 'y@example.com',
  role: 'USER',
  createdAt: '2026-02-01T00:00:00Z',
  bannedAt: null,
  deletedAt: null,
  listingsCount: 2,
  bio: 'hello',
  avatarUrl: null,
  authProvider: 'EMAIL',
  twoFactorEnabled: false,
  banReason: null,
  listingCounts: { AVAILABLE: 1, RESERVED: 0, SOLD: 1, REMOVED: 0 },
  reportsAgainst: 0,
  recentAudit: [],
  flags: { ...noFlags, ...flags },
});

function fakeServer(user: AdminUserDetailDto) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url} ${init?.body ?? ''}`.trim());
      if (url.includes('/ban') && method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ ...user, bannedAt: '2026-03-01T00:00:00Z', banReason: 'x' }),
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(user), { status: 200 }));
    }),
  );
  return calls;
}

function renderUserPage(viewer: CurrentUserDto | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(CURRENT_USER_KEY, viewer);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin/users/11111111-1111-4111-8111-111111111111']}>
          <Routes>
            <Route path="/admin/users/:id" element={<AdminUserPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/login" element={<p>login page</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

describe('Admin user page: actions follow the flags', () => {
  it('a moderator on a plain user sees only Ban', async () => {
    fakeServer(detail({ canBan: true }));
    renderUserPage(me({ role: 'MODERATOR' }));
    expect(await screen.findByRole('button', { name: 'Ban' })).toBeTruthy();
    for (const name of ['Unban', 'Edit profile', 'Change role', 'Delete account']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('an admin sees edit / role / delete / ban, but not unban for an active user', async () => {
    fakeServer(
      detail({
        canBan: true,
        canEdit: true,
        canChangeRole: true,
        canDelete: true,
        allowedRoles: ['MODERATOR'],
      }),
    );
    renderUserPage(me());
    expect(await screen.findByRole('button', { name: 'Edit profile' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change role' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ban' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unban' })).toBeNull();
  });

  it('no flag → no button, and a clear explanation (equal rank / super admin)', async () => {
    fakeServer(detail({}));
    renderUserPage(me());
    expect(await screen.findByText(/You cannot act on this user/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ban' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
  });

  it('the ban dialog requires a reason, then posts it', async () => {
    const calls = fakeServer(detail({ canBan: true }));
    renderUserPage(me({ role: 'MODERATOR' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ban' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ban this user' }));
    expect(await within(dialog).findByText('Required.')).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Scam' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ban this user' }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.includes('POST /api/admin/users/') && c.includes('"reason":"Scam"')),
      ).toBe(true),
    );
  });

  it('the delete dialog stays disabled until the username is typed', async () => {
    fakeServer(detail({ canDelete: true }));
    renderUserPage(me());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete this account' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Type “yassine”/), {
      target: { value: 'yassine' },
    });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('Staff guard', () => {
  it('a plain user sees the staff-only page (403), a guest goes to the login page', async () => {
    fakeServer(detail({}));
    renderUserPage(me({ role: 'USER' }));
    expect(await screen.findByText('Staff only')).toBeTruthy();
    cleanup();
    renderUserPage(null);
    expect(await screen.findByText('login page')).toBeTruthy();
  });
});

describe('Delete my account', () => {
  const renderSection = (user: CurrentUserDto) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <MemoryRouter>
            <DeleteAccountSection user={user} />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );
  };

  it('email account: password field; empty submit is refused before any request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderSection(me({ role: 'USER' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account…' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete my account for good' }));
    expect(await within(dialog).findByText('Required.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('validation messages are translated in Arabic', async () => {
    await changeLanguage('ar');
    renderSection(me({ role: 'USER' }));
    fireEvent.click(screen.getByRole('button', { name: 'حذف حسابي…' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف حسابي نهائيًا' }));
    expect(await within(dialog).findByText('حقل إلزامي.')).toBeTruthy();
  });

  it('42 account: type the username (wrong text refused); 2FA code field only when 2FA is on', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderSection(me({ role: 'USER', authProvider: 'FORTY_TWO', email: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account…' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('Two-factor code')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(/Type your username/), {
      target: { value: 'someone' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete my account for good' }));
    expect(await within(dialog).findByText('The text you typed does not match.')).toBeTruthy();
    cleanup();
    renderSection(
      me({ role: 'USER', authProvider: 'FORTY_TWO', email: null, twoFactorEnabled: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account…' }));
    expect(await screen.findByLabelText('Two-factor code')).toBeTruthy();
  });

  it('super admins see an explanation instead of the button', () => {
    renderSection(me({ role: 'SUPER_ADMIN' }));
    expect(screen.queryByRole('button', { name: 'Delete my account…' })).toBeNull();
    expect(screen.getByText(/cannot be deleted from the app/)).toBeTruthy();
  });
});
