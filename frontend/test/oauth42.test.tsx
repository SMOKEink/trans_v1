import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import LoginPage from '../src/features/auth/LoginPage';
import SignupPage from '../src/features/auth/SignupPage';
import FortyTwoUnavailablePage from '../src/features/oauth42/FortyTwoUnavailablePage';

const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

// /auth/session = guest, /auth/42/status = what the test wants.
function stubServer(available: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.includes('/auth/42/status') ? json({ available }) : json({ user: null }),
    ),
  );
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/login/42-unavailable" element={<FortyTwoUnavailablePage />} />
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

describe('42 button', () => {
  it('is a real link to /api/auth/42 (next + lang) when 42 is available', async () => {
    stubServer(true);
    renderAt('/login?next=%2Fsell');
    const link = await screen.findByRole('link', { name: 'Log in with 42' });
    expect(link.getAttribute('href')).toBe('/api/auth/42?next=%2Fsell&lang=en');
  });

  it('is disabled with an explanation when 42 is unavailable (login and signup)', async () => {
    stubServer(false);
    renderAt('/login');
    const button = await screen.findByRole('button', { name: 'Log in with 42' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await screen.findByText('42 login is not available on this site right now.');
    cleanup();

    renderAt('/signup');
    const signup = await screen.findByRole('button', { name: 'Sign up with 42' });
    expect((signup as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('/login?error=…', () => {
  it.each([
    ['OAUTH_STATE_INVALID', 'The 42 login could not be verified. Please try again.'],
    ['OAUTH_DENIED', 'You cancelled the 42 login. You can try again or log in with your email.'],
    ['FORTY_TWO_UNAVAILABLE', '42 login is unavailable right now. Please try again later.'],
  ])('%s is translated', async (code, text) => {
    stubServer(true);
    renderAt(`/login?error=${code}`);
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('a banned 42 account sees the ban and its reason', async () => {
    stubServer(true);
    renderAt('/login?error=ACCOUNT_BANNED&reason=Scam%20ads');
    await screen.findByText('Reason: Scam ads');
  });

  it('shows the message in Arabic', async () => {
    await changeLanguage('ar');
    stubServer(true);
    renderAt('/login?error=OAUTH_DENIED');
    await screen.findByText(/لقد ألغيت تسجيل الدخول عبر 42/);
  });

  it('ignores an unknown error code (nothing from the URL is shown)', async () => {
    stubServer(true);
    renderAt('/login?error=<b>hacked</b>');
    await screen.findByRole('link', { name: 'Log in with 42' });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});

describe('/login/42-unavailable', () => {
  it('is translated and offers retry + email login', async () => {
    await changeLanguage('fr');
    renderAt('/login/42-unavailable');
    expect(screen.getByRole('heading', { name: 'Connexion 42 indisponible' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Réessayer' }).getAttribute('href')).toBe(
      '/api/auth/42',
    );
    expect(screen.getByRole('link', { name: 'Se connecter par e-mail' })).toBeTruthy();
  });
});
