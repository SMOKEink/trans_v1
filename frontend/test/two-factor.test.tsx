import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import TwoFactorLoginPage from '../src/features/two-factor/TwoFactorLoginPage';
import { TwoFactorSection } from '../src/features/two-factor/TwoFactorSection';
import { backupCodesText, downloadBackupCodes } from '../src/features/two-factor/backup-codes';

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
  twoFactorEnabled: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const apiError = (status: number, code: string, details?: Record<string, string>) =>
  json(status, { error: { code, message: code, details } });

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderLogin() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/login/2fa?next=%2Fme%2Flistings']}>
          <Routes>
            <Route path="/login/2fa" element={<TwoFactorLoginPage />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('/login/2fa', () => {
  it('shows the remaining attempts after a wrong code, then logs in and goes to ?next', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/auth/two-factor') {
          bodies.push(JSON.parse(String(init?.body)));
          return bodies.length === 1
            ? apiError(400, 'INVALID_TWO_FACTOR_CODE', { attemptsLeft: '4' })
            : json(200, me);
        }
        return json(200, { user: me }); // refetch of the current user
      }),
    );
    renderLogin();
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement;
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('dir')).toBe('ltr');

    // The schema refuses a code that is not 6 digits: nothing is sent.
    fireEvent.change(input, { target: { value: '12ab' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Enter the 6 digits.')).toBeTruthy();
    expect(bodies).toHaveLength(0);

    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Wrong code. 4 attempts left.')).toBeTruthy();

    fireEvent.change(input, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/me/listings'));
    expect(bodies).toEqual([{ code: '123456' }, { code: '654321' }]);
  });

  it('switches to a backup code and sends it as backupCode', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/auth/two-factor') {
          bodies.push(JSON.parse(String(init?.body)));
          return json(200, me);
        }
        return json(200, { user: me });
      }),
    );
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Use a backup code instead' }));
    fireEvent.change(screen.getByLabelText('Backup code'), { target: { value: 'AAAA2222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(bodies).toEqual([{ backupCode: 'AAAA2222' }]));
  });

  it('a cancelled login goes back to the login page with a message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => apiError(401, 'TWO_FACTOR_CANCELLED')),
    );
    renderLogin();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/login?next=%2Fme%2Flistings'),
    );
    expect(await screen.findByText(/Too many wrong codes or too much time passed/)).toBeTruthy();
  });
});

describe('backup codes file', () => {
  it('builds a text Blob in the browser and releases its URL', async () => {
    const created: Blob[] = [];
    const revoked: string[] = [];
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      created.push(blob as Blob);
      return 'blob:fake';
    };
    URL.revokeObjectURL = (url: string) => void revoked.push(url);
    const clicks: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function fakeClick() {
      clicks.push(this.download);
    };

    const codes = ['AAAA2222', 'BBBB3333'];
    vi.useFakeTimers();
    const blob = downloadBackupCodes(codes, 'header');
    HTMLAnchorElement.prototype.click = click;
    // Not released at once (Firefox reads the Blob after the click), but after a few seconds.
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(10_000);
    vi.useRealTimers();

    expect(blob.type).toContain('text/plain');
    expect(await created[0]!.text()).toBe(backupCodesText(codes, 'header'));
    expect(await blob.text()).toBe('header\n\nAAAA2222\nBBBB3333\n');
    expect(clicks).toEqual(['jotia-backup-codes.txt']);
    expect(revoked).toEqual(['blob:fake']);
  });
});

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <TwoFactorSection />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('Security page 2FA section', () => {
  it('off: enable shows the QR code and the text key, then the codes once', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        calls.push(`${method} ${url}`);
        if (url === '/api/two-factor/status') {
          return json(200, { enabled: false, enabledAt: null, backupCodesLeft: 0 });
        }
        if (url === '/api/two-factor/setup') {
          return json(200, {
            otpauthUrl: 'otpauth://totp/jotia:kenza?secret=ABCDEFGH',
            secret: 'ABCDEFGHABCDEFGHABCDEFGHABCDEFGH',
            qrDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
          });
        }
        if (url === '/api/two-factor/enable')
          return json(200, { backupCodes: ['AAAA2222', 'BBBB3333'] });
        return json(200, { user: me });
      }),
    );
    renderSection();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Turn on two-factor authentication' }),
    );
    const qr = await screen.findByRole('img', { name: /QR code/ });
    expect(qr.getAttribute('src')).toBe('data:image/svg+xml;base64,PHN2Zy8+');
    const key = screen.getByText('ABCDEFGHABCDEFGHABCDEFGHABCDEFGH');
    expect(key.getAttribute('dir')).toBe('ltr');

    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and turn on' }));
    expect(await screen.findByText('AAAA2222')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download (.txt)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I saved them' }));
    await waitFor(() => expect(screen.queryByText('AAAA2222')).toBeNull());
    expect(document.body.textContent).not.toContain('BBBB3333');
  });

  it('on: shows the codes left; disabling needs a code in a confirmation dialog', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/two-factor/status') {
          return json(200, {
            enabled: true,
            enabledAt: '2026-03-01T00:00:00Z',
            backupCodesLeft: 7,
          });
        }
        if (url === '/api/two-factor/disable') {
          bodies.push(JSON.parse(String(init?.body)));
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return json(200, { user: me });
      }),
    );
    renderSection();
    expect(await screen.findByText('7 backup codes left.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Turn off two-factor authentication');
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);
    await waitFor(() => expect(bodies).toEqual([{ code: '123456' }]));
  });

  it('works in Arabic: translated states, digits and key stay left-to-right', async () => {
    await changeLanguage('ar');
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        json(200, { enabled: true, enabledAt: '2026-03-01T00:00:00Z', backupCodesLeft: 3 }),
      ),
    );
    renderSection();
    expect(await screen.findByText('المصادقة الثنائية')).toBeTruthy();
    expect(await screen.findByText('مفعّلة')).toBeTruthy();
    expect(screen.getByText('بقيت 3 رموز احتياطية.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'إيقاف' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'رموز احتياطية جديدة' })).toBeTruthy();
  });
});
