import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ListingDetailDto, ProfileRatingDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { StarRating, StarRatingInput } from '../src/components/ui';
import { RateSeller } from '../src/features/ratings/RateSeller';
import { RatingSummary } from '../src/features/ratings/RatingSummary';
import { RatingsList } from '../src/features/ratings/RatingsList';
import { useState } from 'react';

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>{node}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const sold = {
  id: '11111111-1111-4111-8111-111111111111',
  seller: { id: 's1', username: 'amina', avatarUrl: null, memberSince: '2026-01-01T00:00:00Z' },
  canRate: true,
  myRating: null,
} as unknown as ListingDetailDto;

describe('StarRatingInput', () => {
  function Harness({ onChange }: { onChange: (n: number) => void }) {
    const [value, setValue] = useState<number | null>(null);
    return (
      <StarRatingInput
        legend="Your rating"
        value={value}
        onChange={(n) => {
          setValue(n);
          onChange(n);
        }}
      />
    );
  }

  it('is a radio group of five stars named "n out of 5"', () => {
    const onChange = vi.fn();
    wrap(<Harness onChange={onChange} />);
    const group = screen.getByRole('group', { name: 'Your rating' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      '1 out of 5',
      '2 out of 5',
      '3 out of 5',
      '4 out of 5',
      '5 out of 5',
    ]);
    fireEvent.click(screen.getByRole('radio', { name: '4 out of 5' }));
    expect(onChange).toHaveBeenCalledWith(4);
    expect((screen.getByRole('radio', { name: '4 out of 5' }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('display has one accessible name', () => {
    wrap(<StarRating value={4} />);
    expect(screen.getByRole('img', { name: '4 out of 5' })).toBeTruthy();
  });
});

describe('RateSeller', () => {
  it('needs stars, then sends stars + comment', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        { id: 'r1', stars: 4, comment: 'Good', createdAt: '2026-12-01T00:00:00Z' },
        { status: 201 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    wrap(<RateSeller listing={sold} />);
    expect(screen.getByRole('heading', { name: 'Rate the seller' })).toBeTruthy();

    // no stars chosen: refused locally, nothing sent
    fireEvent.click(screen.getByRole('button', { name: 'Send my rating' }));
    await screen.findByText('Choose a number of stars.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: '4 out of 5' }));
    fireEvent.change(screen.getByLabelText(/Comment/), { target: { value: '  Good  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send my rating' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/listings/${sold.id}/rating`);
    expect(JSON.parse(init.body as string)).toEqual({ stars: 4, comment: 'Good' });
  });

  it('after rating: read-only "Your rating"; nothing for others', () => {
    wrap(
      <RateSeller
        listing={{
          ...sold,
          canRate: false,
          myRating: { id: 'r1', stars: 4, comment: 'Good', createdAt: '2026-12-01T00:00:00Z' },
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Your rating' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '4 out of 5' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send my rating' })).toBeNull();
    cleanup();
    const { container } = wrap(<RateSeller listing={{ ...sold, canRate: false }} />);
    expect(container.textContent).toBe('');
  });
});

describe('RatingSummary', () => {
  it('English: singular / plural', () => {
    wrap(<RatingSummary rating={{ average: 4.3, count: 12 }} />);
    expect(screen.getByText('4.3 / 5 (12 ratings)')).toBeTruthy();
    cleanup();
    wrap(<RatingSummary rating={{ average: 4, count: 1 }} />);
    expect(screen.getByText('4.0 / 5 (1 rating)')).toBeTruthy();
  });

  it('Arabic: the six plural forms', async () => {
    await changeLanguage('ar');
    const expected: [number, string][] = [
      [1, '4,0 / 5 (تقييم واحد)'],
      [2, '4,0 / 5 (تقييمان)'],
      [5, '4,0 / 5 (5 تقييمات)'],
      [11, '4,0 / 5 (11 تقييمًا)'],
      [100, '4,0 / 5 (100 تقييم)'],
    ];
    for (const [count, text] of expected) {
      const { unmount } = wrap(<RatingSummary rating={{ average: 4, count }} />);
      expect(screen.getByText(text), String(count)).toBeTruthy();
      unmount();
    }
  });

  it('no rating yet', () => {
    wrap(<RatingSummary rating={{ average: null, count: 0 }} />);
    expect(screen.getByText('No ratings yet')).toBeTruthy();
  });
});

describe('RatingsList', () => {
  const item = (over: Partial<ProfileRatingDto>): ProfileRatingDto => ({
    id: 'r1',
    stars: 5,
    comment: 'مرحبا',
    createdAt: '2026-12-01T10:00:00Z',
    rater: { id: 'u1', username: 'sara', avatarUrl: null, deleted: false },
    listing: { id: 'l1', title: 'Old bike', visible: true },
    ...over,
  });

  it('shows stars, comment (dir=auto), rater, deleted user, listing link only when visible', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          items: [
            item({}),
            item({
              id: 'r2',
              stars: 2,
              comment: null,
              rater: { id: 'u2', username: '', avatarUrl: null, deleted: true },
              listing: { id: 'l2', title: 'Sold thing', visible: false },
            }),
          ],
          page: 1,
          pageSize: 20,
          total: 2,
        }),
      ),
    );
    wrap(<RatingsList username="amina" />);
    expect(await screen.findByText('مرحبا')).toBeTruthy();
    expect(screen.getByText('مرحبا').getAttribute('dir')).toBe('auto');
    expect(screen.getByRole('link', { name: 'sara' }).getAttribute('href')).toBe('/u/sara');
    expect(screen.getByText('Deleted user')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Old bike/ }).getAttribute('href')).toBe(
      '/listings/l1',
    );
    expect(screen.queryByRole('link', { name: /Sold thing/ })).toBeNull();
    expect(screen.getByText(/Sold thing/)).toBeTruthy();
    expect(screen.getByRole('img', { name: '2 out of 5' })).toBeTruthy();
  });

  it('empty state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ items: [], page: 1, pageSize: 20, total: 0 })),
    );
    wrap(<RatingsList username="amina" />);
    expect(await screen.findByText('No ratings yet')).toBeTruthy();
  });
});
