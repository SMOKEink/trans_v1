import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto, PublicProfileDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { ApiError } from '../src/lib/api';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { uploadWithProgress } from '../src/lib/upload';
import SettingsProfilePage from '../src/features/profile/SettingsProfilePage';
import PublicProfilePage from '../src/features/profile/PublicProfilePage';

// A fake XMLHttpRequest: the test decides when progress and the answer arrive.
class FakeXhr {
  static last: FakeXhr;
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  withCredentials = false;
  status = 0;
  responseText = '';
  method = '';
  url = '';
  body: unknown;
  aborted = false;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  answer(status: number, body: unknown) {
    this.status = status;
    this.responseText = body === undefined ? '' : JSON.stringify(body);
    this.onload?.();
  }
}

beforeEach(() => vi.stubGlobal('XMLHttpRequest', FakeXhr));
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

describe('uploadWithProgress', () => {
  it('sends the form to /api<path> with the method and reports progress', async () => {
    const percents: number[] = [];
    const form = new FormData();
    const promise = uploadWithProgress<{ ok: boolean }>('/users/me/avatar', form, {
      method: 'PUT',
      onProgress: (p) => percents.push(p),
    });
    const xhr = FakeXhr.last;
    expect([xhr.method, xhr.url, xhr.body]).toEqual(['PUT', '/api/users/me/avatar', form]);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 5, total: 0 }); // ignored
    xhr.answer(200, { ok: true });
    await expect(promise).resolves.toEqual({ ok: true });
    expect(percents).toEqual([25, 100]);
  });

  it('defaults to POST and understands 204', async () => {
    const promise = uploadWithProgress('/x', new FormData());
    expect(FakeXhr.last.method).toBe('POST');
    FakeXhr.last.answer(204, undefined);
    await expect(promise).resolves.toBeUndefined();
  });

  it('turns an error answer into an ApiError with code, fields and details', async () => {
    const promise = uploadWithProgress('/x', new FormData());
    FakeXhr.last.answer(400, {
      error: {
        code: 'UNEXPECTED_FILE',
        message: 'x',
        fields: { avatar: 'UNEXPECTED_FILE' },
        details: { a: 'b' },
      },
    });
    await expect(promise).rejects.toMatchObject({
      status: 400,
      code: 'UNEXPECTED_FILE',
      fields: { avatar: 'UNEXPECTED_FILE' },
      details: { a: 'b' },
    });
  });

  it('413 and a non-JSON error answer', async () => {
    const first = uploadWithProgress('/x', new FormData());
    FakeXhr.last.answer(413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'x' } });
    await expect(first).rejects.toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });

    const second = uploadWithProgress('/x', new FormData());
    FakeXhr.last.status = 502;
    FakeXhr.last.responseText = '<html>Bad gateway</html>';
    FakeXhr.last.onload?.();
    await expect(second).rejects.toMatchObject({ status: 502, code: 'INTERNAL_ERROR' });
  });

  it('network failure → ApiError NETWORK', async () => {
    const promise = uploadWithProgress('/x', new FormData());
    FakeXhr.last.onerror?.();
    const error = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('aborting with the signal cancels the request (AbortError)', async () => {
    const controller = new AbortController();
    const promise = uploadWithProgress('/x', new FormData(), { signal: controller.signal });
    controller.abort();
    expect(FakeXhr.last.aborted).toBe(true);
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});

const me: CurrentUserDto = {
  id: 'u1',
  username: 'kenza',
  email: 'k@example.com',
  authProvider: 'EMAIL',
  role: 'USER',
  language: 'EN',
  bio: 'Hello',
  avatarUrl: '/uploads/public/avatars/a.webp',
  twoFactorEnabled: false,
  createdAt: '2026-01-01T00:00:00Z',
};

const profile: PublicProfileDto = {
  id: 'u1',
  username: 'kenza',
  avatarUrl: null,
  bio: 'I sell books',
  memberSince: '2026-03-15T00:00:00Z',
  rating: { average: null, count: 0 },
  listings: [],
};

function renderPage(path: string, current: CurrentUserDto | null, profileData?: PublicProfileDto) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(CURRENT_USER_KEY, current);
  if (profileData) client.setQueryData(['profile', profileData.username], profileData);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/settings/profile" element={<SettingsProfilePage />} />
            <Route path="/u/:username" element={<PublicProfilePage />} />
            <Route path="/login" element={<p>login page</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('profile pages', () => {
  it('settings: guests go to the login page', () => {
    renderPage('/settings/profile', null);
    expect(screen.getByText('login page')).toBeTruthy();
  });

  it('settings: shows the form, avatar buttons and the file input', () => {
    renderPage('/settings/profile', me);
    expect((screen.getByLabelText('Username') as HTMLInputElement).value).toBe('kenza');
    expect((screen.getByLabelText('Bio') as HTMLTextAreaElement).value).toBe('Hello');
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();
    expect(document.querySelector('input[type=file]')?.getAttribute('accept')).toBe(
      'image/jpeg,image/png,image/webp',
    );
  });

  it('settings: renders in Arabic (right to left texts)', async () => {
    await changeLanguage('ar');
    renderPage('/settings/profile', me);
    expect(screen.getByLabelText('اسم المستخدم')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تغيير الصورة' })).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('public profile: shows name, bio, member since, no-ratings text and the empty listings', async () => {
    renderPage('/u/kenza', null, profile);
    expect(await screen.findByRole('heading', { name: 'kenza' })).toBeTruthy();
    expect(screen.getByText('I sell books')).toBeTruthy();
    expect(screen.getByText(/Member since/)).toBeTruthy();
    expect(screen.getByText('No ratings yet')).toBeTruthy();
    expect(screen.getByText('No listings yet')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull(); // not my profile
  });

  it('public profile: my own profile shows "Edit profile"', async () => {
    renderPage('/u/kenza', me, profile);
    const link = await screen.findByRole('link', { name: 'Edit profile' });
    expect(link.getAttribute('href')).toBe('/settings/profile');
  });

  it('public profile in Arabic', async () => {
    await changeLanguage('ar');
    renderPage('/u/kenza', null, profile);
    await waitFor(() => expect(screen.getByText('لا توجد تقييمات بعد')).toBeTruthy());
  });
});
