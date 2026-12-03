import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ApiKeyDto, CurrentUserDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import ApiKeysPage from '../src/features/api-keys/ApiKeysPage';

// jsdom does not implement the native <dialog> methods: a minimal stand-in (open attribute only).
HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open');
};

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

const key = (id: string, name: string, revokedAt: string | null = null): ApiKeyDto => ({
  id,
  name,
  prefix: `jotia_${id}ab`.slice(0, 12),
  createdAt: '2026-03-01T10:00:00Z',
  lastUsedAt: null,
  revokedAt,
});

const SECRET = 'jotia_SECRET-VALUE-SHOWN-ONCE-0123456789abcdefghi';

// A tiny fake server: the list lives here, fetch answers like our API.
function fakeServer(initial: ApiKeyDto[]) {
  let keys = initial;
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      const json = (status: number, body: unknown) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (method === 'GET') return json(200, { items: keys });
      if (method === 'POST') {
        const created = key('new', JSON.parse(String(init?.body)).name);
        keys = [created, ...keys];
        return json(201, { key: SECRET, apiKey: created });
      }
      const id = url.split('/').pop();
      keys = keys.map((k) => (k.id === id ? { ...k, revokedAt: '2026-04-01T00:00:00Z' } : k));
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
  return calls;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(CURRENT_USER_KEY, me);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <ApiKeysPage />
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

describe('ApiKeysPage', () => {
  it('lists keys with a revoked badge and links to the docs', async () => {
    fakeServer([key('aaaa', 'script one'), key('bbbb', 'old one', '2026-02-01T00:00:00Z')]);
    renderPage();
    expect(await screen.findByText('script one')).toBeTruthy();
    expect(screen.getByText('Revoked')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Revoke / })).toHaveLength(1); // none on the revoked key
    const docs = screen.getByRole('link', { name: /API documentation/ });
    expect(docs.getAttribute('href')).toBe('/api/public/docs');
    expect(docs.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/X-API-Key: jotia_/)).toBeTruthy();
  });

  it('shows the full key once in a dialog, then never again', async () => {
    fakeServer([]);
    renderPage();
    fireEvent.change(await screen.findByLabelText('Key name'), { target: { value: 'my script' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create key' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('new-api-key').textContent).toBe(SECRET);
    expect(within(dialog).getByText(/will not be shown again/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /I have copied it/ }));
    await waitFor(() => expect(screen.queryByTestId('new-api-key')).toBeNull());
    // The list shows only the prefix.
    expect(await screen.findByText('my script')).toBeTruthy();
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it('asks for confirmation before revoking', async () => {
    const calls = fakeServer([key('aaaa', 'script one')]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke script one' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/stop working immediately/)).toBeTruthy();
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false); // nothing sent yet
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke key' }));
    await waitFor(() => expect(calls).toContain('DELETE /api/api-keys/aaaa'));
    expect(await screen.findByText('Revoked')).toBeTruthy();
  });

  it('with 3 active keys the form is disabled and the limit is explained', async () => {
    fakeServer([key('aaaa', 'one'), key('bbbb', 'two'), key('cccc', 'three')]);
    renderPage();
    expect(await screen.findByText(/You have 3 active keys/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Create key' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('works in Arabic (right-to-left)', async () => {
    await changeLanguage('ar');
    fakeServer([key('aaaa', 'one')]);
    renderPage();
    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('button', { name: 'إنشاء المفتاح' })).toBeTruthy();
  });
});
