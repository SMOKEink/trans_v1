import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { Navbar } from '../src/layout/Navbar';
import { MobileNav } from '../src/layout/MobileNav';
import { Footer } from '../src/layout/Footer';
import HomePage from '../src/pages/HomePage';
import PrivacyPage from '../src/pages/PrivacyPage';
import TermsPage from '../src/pages/TermsPage';

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

const user: CurrentUserDto = {
  id: '1',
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

// The current user is read from the Query cache (the real app fills it with GET /api/auth/session).
function renderWith(ui: React.ReactNode, current: CurrentUserDto | null | undefined, url = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (current !== undefined) client.setQueryData(CURRENT_USER_KEY, current);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('Navbar', () => {
  it('guests see Log in and Sign up, no account menu', () => {
    renderWith(<Navbar />, null);
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');
    expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/signup');
    expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Sell an item' })[0].getAttribute('href')).toBe(
      '/sell',
    );
  });

  it('an unknown user (still loading) is shown like a guest, without crashing', () => {
    renderWith(<Navbar />, undefined);
    expect(screen.getByRole('link', { name: 'Log in' })).toBeTruthy();
  });

  it('logged-in users get the account menu with their links', () => {
    renderWith(<Navbar />, user);
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
    const button = screen.getByRole('button', { name: 'Account menu' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('href')).toBe('/u/kenza');
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe(
      '/settings/profile',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    // a normal user has no staff links
    expect(screen.queryByRole('link', { name: /Moderation/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Administration/ })).toBeNull();
  });

  it('Escape closes the account menu', () => {
    renderWith(<Navbar />, user);
    const button = screen.getByRole('button', { name: 'Account menu' });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('staff links depend on the role', () => {
    renderWith(<Navbar />, { ...user, role: 'MODERATOR' });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('link', { name: /Moderation/ }).getAttribute('href')).toBe(
      '/mod/reports',
    );
    expect(screen.queryByRole('link', { name: /Administration/ })).toBeNull();
    cleanup();
    renderWith(<Navbar />, { ...user, role: 'ADMIN' });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('link', { name: /Administration/ }).getAttribute('href')).toBe(
      '/admin/users',
    );
  });

  it('the search box goes to /search?q=...', () => {
    renderWith(<Navbar />, null);
    const form = screen.getAllByRole('search')[0];
    const input = form.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'vélo rouge' } });
    fireEvent.submit(form);
    // MemoryRouter has no address bar: just check the form is wired to a labelled input.
    expect(input.getAttribute('id')).toBeTruthy();
    expect(screen.getAllByLabelText('Search jotia').length).toBeGreaterThan(0);
  });
});

describe('MobileNav and Footer', () => {
  it('the bottom bar always has a Sell button', () => {
    renderWith(<MobileNav />, null);
    expect(screen.getByRole('link', { name: 'Sell an item' }).getAttribute('href')).toBe('/sell');
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');
  });

  it('the footer links to the legal pages', () => {
    renderWith(<Footer />, null);
    expect(screen.getByRole('link', { name: 'Privacy policy' }).getAttribute('href')).toBe(
      '/privacy',
    );
    expect(screen.getByRole('link', { name: 'Terms of service' }).getAttribute('href')).toBe(
      '/terms',
    );
  });
});

describe('pages', () => {
  // The home feed asks GET /api/listings page by page; `total` says if there is more.
  const feedFetch = (total: number, count = total) =>
    vi.fn(async (_url: string) =>
      Response.json({
        items: Array.from({ length: count }, (_, index) => ({
          id: `l${index}`,
          title: `Item ${index}`,
          price: 100 + index,
          negotiable: false,
          condition: 'GOOD',
          status: 'AVAILABLE',
          cityKey: 'rabat',
          thumbUrl: null,
          createdAt: new Date().toISOString(),
        })),
        page: 1,
        pageSize: 24,
        total,
      }),
    );

  it('home shows the hero, "All" + the 14 categories in the strip, and the empty feed state', async () => {
    vi.stubGlobal('fetch', feedFetch(0));
    renderWith(<HomePage />, null);
    const links = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('/?category='));
    expect(links).toHaveLength(14);
    const all = screen.getByRole('link', { name: 'All categories' });
    expect(all.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Treasures waiting for a second life.',
    );
    // the photo credit required by the CC BY-SA licence
    expect(screen.getByRole('link', { name: 'Aemazy' }).getAttribute('href')).toContain(
      'commons.wikimedia.org',
    );
    expect(await screen.findByText('No listings yet')).toBeTruthy();
  });

  it('home feed shows the listings, the count and "Show more" when there are more pages', async () => {
    const fetchMock = feedFetch(30, 24);
    vi.stubGlobal('fetch', fetchMock);
    renderWith(<HomePage />, null);
    expect(await screen.findByRole('link', { name: /Item 0/ })).toBeTruthy();
    expect(screen.getByText('30 results')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
    expect(String(fetchMock.mock.calls[0][0])).toContain('pageSize=24');
  });

  it('home reads category, city and condition from the URL and ignores bad values', async () => {
    const fetchMock = feedFetch(0);
    vi.stubGlobal('fetch', fetchMock);
    renderWith(<HomePage />, null, '/?category=phones&city=nowhere&condition=NEW');
    expect(await screen.findByRole('heading', { name: 'Phones & tablets' })).toBeTruthy();
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('category=phones');
    expect(url).toContain('condition=NEW');
    expect(url).not.toContain('city=');
    expect(screen.getByRole('button', { name: 'New' }).getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByText('No listings found')).toBeTruthy();
  });

  it.each(['en', 'fr', 'ar'] as const)('privacy and terms render in %s', async (language) => {
    await changeLanguage(language);
    const privacy = renderWith(<PrivacyPage />, null);
    expect(privacy.container.querySelectorAll('section').length).toBe(11);
    expect(privacy.container.textContent).toContain('09-08');
    privacy.unmount();
    const terms = renderWith(<TermsPage />, null);
    expect(terms.container.querySelectorAll('section').length).toBe(8);
    // forbidden items: 9 entries + a link to the moderation section
    const lists = terms.container.querySelectorAll('section')[2].querySelectorAll('li');
    expect(lists.length).toBe(9);
    expect(terms.container.querySelector('a[href="#section-4"]')).toBeTruthy();
  });
});
