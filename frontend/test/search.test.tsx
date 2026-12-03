import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { changeLanguage } from '../src/i18n';
import i18n from '../src/i18n';
import SearchPage from '../src/features/search/SearchPage';
import { SearchBox } from '../src/layout/SearchBox';
import { readFilters, writeFilters } from '../src/features/search/search-params';

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 };
const card = (id: string, title: string) => ({
  id,
  title,
  price: 100,
  negotiable: false,
  condition: 'GOOD',
  status: 'AVAILABLE',
  categoryKey: 'phones',
  cityKey: 'rabat',
  thumbUrl: null,
  createdAt: '2026-11-01T00:00:00Z',
});

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.scrollTo = vi.fn();
  fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ ...emptyPage, items: [card('1', 'Samsung')], total: 23 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

function renderSearch(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <SearchBox />
        <SearchPage />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const urls = () => fetchMock.mock.calls.map((call) => String(call[0]));
const where = () => screen.getByTestId('where').textContent;

describe('F08 URL <-> filters', () => {
  it('round trips every filter and leaves defaults out', () => {
    const url =
      'q=bike&category=sports&city=rabat&condition=GOOD&minPrice=10&maxPrice=500&sort=price_asc&page=3';
    const filters = readFilters(new URLSearchParams(url));
    expect(filters).toMatchObject({ q: 'bike', category: 'sports', sort: 'price_asc', page: 3 });
    expect(writeFilters(filters).toString()).toBe(url);
    expect(writeFilters(readFilters(new URLSearchParams())).toString()).toBe('');
  });

  it('ignores bad values typed by hand in the URL', () => {
    const filters = readFilters(
      new URLSearchParams('category=nope&sort=hack&minPrice=-5&page=abc&maxPrice=1e9'),
    );
    expect(filters).toMatchObject({ category: '', sort: 'newest', minPrice: '', page: 1 });
    expect(filters.maxPrice).toBe('');
  });

  it('restores the filters from the URL into the controls and the request', async () => {
    renderSearch('/search?q=bike&category=sports&sort=price_desc&minPrice=50');
    expect(screen.getByLabelText('Search listings')).toHaveProperty('value', 'bike');
    expect(screen.getByLabelText('Category')).toHaveProperty('value', 'sports');
    expect(screen.getByLabelText('Sort by')).toHaveProperty('value', 'price_desc');
    expect(screen.getByLabelText('Minimum price (MAD)')).toHaveProperty('value', '50');
    await screen.findByText('23 results');
    expect(urls()).toEqual(['/api/listings?q=bike&category=sports&minPrice=50&sort=price_desc']);
  });

  it('pre-fills the navbar search box from /search?q=', () => {
    renderSearch('/search?q=samsung');
    expect(screen.getByRole('searchbox', { name: 'Search jotia' })).toHaveProperty(
      'value',
      'samsung',
    );
  });
});

describe('F08 behaviour', () => {
  it('debounces typing: one request after 300 ms of silence, URL replaced', async () => {
    renderSearch('/search');
    await screen.findByText('23 results');
    vi.useFakeTimers(); // from here on we control the clock
    fetchMock.mockClear();
    const box = screen.getByLabelText('Search listings');
    for (const text of ['b', 'bi', 'bik', 'bike'])
      fireEvent.change(box, { target: { value: text } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(urls()).toEqual(['/api/listings?q=bike']);
    expect(where()).toBe('/search?q=bike');
  });

  it('cancels the outdated request (passes an AbortSignal)', async () => {
    renderSearch('/search');
    await screen.findByText('23 results');
    const first = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(first.signal).toBeInstanceOf(AbortSignal);
    fetchMock.mockImplementation(() => new Promise(() => {})); // never answers
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'phones' } });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'sports' } });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect((fetchMock.mock.calls[1]![1] as RequestInit).signal?.aborted).toBe(true);
  });

  it('a filter change resets the page to 1; a page change keeps the filters', async () => {
    renderSearch('/search?category=phones&page=3');
    await screen.findByText('23 results');
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'rabat' } });
    expect(where()).toBe('/search?category=phones&city=rabat');
    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    expect(where()).toBe('/search?category=phones&city=rabat&page=2');
    expect(window.scrollTo).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'price_asc' } });
    expect(where()).toBe('/search?category=phones&city=rabat&sort=price_asc');
  });

  it('shows a translated error for a bad price and does not send it', async () => {
    renderSearch('/search?minPrice=500');
    await screen.findByText('23 results');
    vi.useFakeTimers();
    fetchMock.mockClear();
    fireEvent.change(screen.getByLabelText('Maximum price (MAD)'), { target: { value: '100' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(screen.getByText('The minimum price must not be above the maximum.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Maximum price (MAD)'), { target: { value: '900' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(where()).toBe('/search?minPrice=500&maxPrice=900');
  });

  it('empty result: empty state with a clear action', async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify(emptyPage), { status: 200 }),
    );
    renderSearch('/search?q=zzz&category=phones');
    await screen.findByText('No listings found');
    expect(screen.getByText('No results')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    expect(where()).toBe('/search');
  });

  it('shows a translated error when the server fails', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'x' } }), {
          status: 429,
        }),
    );
    renderSearch('/search');
    expect((await screen.findByRole('alert')).textContent).toContain('Too many');
  });
});

describe('F08 count text in en, fr and ar (plural forms)', () => {
  const count = (n: number) => i18n.t('search.results', { count: n });

  it('english: one / other', () => {
    expect([count(1), count(23)]).toEqual(['1 result', '23 results']);
  });

  it('french: 0 and 1 are singular', async () => {
    await changeLanguage('fr');
    expect([count(0), count(1), count(2)]).toEqual(['0 résultats', '1 résultat', '2 résultats']);
    expect(count(1_000_000)).toBe('1000000 de résultats');
  });

  it('arabic: zero, one, two, few (3-10), many (11-99), other (100)', async () => {
    await changeLanguage('ar');
    expect(count(0)).toBe('لا توجد نتائج');
    expect(count(1)).toBe('نتيجة واحدة');
    expect(count(2)).toBe('نتيجتان');
    expect(count(5)).toBe('5 نتائج');
    expect(count(11)).toBe('11 نتيجة');
    expect(count(100)).toBe('100 نتيجة');
  });
});
