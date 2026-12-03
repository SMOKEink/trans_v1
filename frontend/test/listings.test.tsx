import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto, ListingDetailDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ApiError } from '../src/lib/api';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { ListingForm } from '../src/features/listings/ListingForm';
import { MarkSoldDialog } from '../src/features/listings/MarkSoldDialog';
import { ListingDetail } from '../src/features/listings/ListingDetailPage';

// jsdom does not implement the native <dialog> methods: a tiny stand-in is enough.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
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

const listing: ListingDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Samsung A52',
  description: 'Very good\nphone',
  price: 1500,
  negotiable: true,
  condition: 'GOOD',
  status: 'AVAILABLE',
  categoryKey: 'phones',
  cityKey: 'casablanca',
  thumbUrl: null,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  photos: [
    {
      id: 'p1',
      url: '/uploads/public/listings/a.webp',
      thumbUrl: '/uploads/public/listings/a-t.webp',
    },
    {
      id: 'p2',
      url: '/uploads/public/listings/b.webp',
      thumbUrl: '/uploads/public/listings/b-t.webp',
    },
  ],
  seller: { id: 'u1', username: 'kenza', avatarUrl: null, memberSince: '2026-01-01T00:00:00Z' },
  favoriteCount: 0,
  isFavorite: false,
  isOwner: false,
  canRate: false,
  myRating: null,
};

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

describe('ListingForm', () => {
  it('shows translated messages for an empty form and does not submit', async () => {
    const onSubmit = vi.fn();
    wrap(<ListingForm submitLabel="Go" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(4));
    const messages = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(messages).toContain('Required.'); // price, category and city
    expect(messages.some((m) => m?.startsWith('At least 1 characters'))).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('too long title and a price above the limit give limit-aware messages', async () => {
    wrap(<ListingForm submitLabel="Go" onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'x'.repeat(81) } });
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '20000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await screen.findByText('At most 80 characters.');
    expect(screen.getByText('Must be at most 10000000.')).toBeTruthy();
  });

  it('submits the valid values (trimmed) and maps a server field error back to the field', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new ApiError(400, 'VALIDATION_FAILED', { title: 'TOO_LONG:80' }));
    wrap(<ListingForm submitLabel="Go" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '  Bike  ' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Nice' } });
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'sports' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'rabat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      title: 'Bike',
      price: 250,
      negotiable: false,
      condition: 'GOOD',
      categoryKey: 'sports',
      cityKey: 'rabat',
    });
    // The server's code for the title is shown under the title field.
    expect(await screen.findByText('At most 80 characters.')).toBeTruthy();
  });

  it('is translated in Arabic', async () => {
    await changeLanguage('ar');
    wrap(<ListingForm submitLabel="متابعة" onSubmit={vi.fn()} />);
    expect(screen.getByLabelText('العنوان')).toBeTruthy();
    expect(screen.getByLabelText('المدينة')).toBeTruthy();
  });
});

describe('MarkSoldDialog', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          items: [
            { id: 'b1', username: 'amine', avatarUrl: null },
            { id: 'b2', username: 'sara', avatarUrl: null },
          ],
        }),
      ),
    );
  });

  it('lists the people who chatted + "sold outside jotia", and confirms the chosen buyer', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    wrap(<MarkSoldDialog listingId={listing.id} open onClose={vi.fn()} onConfirm={onConfirm} />);
    expect(await screen.findByLabelText('amine')).toBeTruthy();
    expect(screen.getByLabelText('sara')).toBeTruthy();
    const outside = screen.getByLabelText('Sold outside jotia') as HTMLInputElement;
    expect(outside.checked).toBe(true); // the safe default: no buyer

    fireEvent.click(screen.getByLabelText('sara'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm sale' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('b2'));
  });

  it('"sold outside jotia" sends null; a server error stays in the dialog', async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('x'), { code: 'INVALID_BUYER' }));
    wrap(<MarkSoldDialog listingId={listing.id} open onClose={vi.fn()} onConfirm={onConfirm} />);
    await screen.findByLabelText('amine');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm sale' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(null));
    await screen.findByRole('alert');
  });

  it('says so when nobody wrote about the item', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ items: [] })),
    );
    wrap(<MarkSoldDialog listingId={listing.id} open onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(await screen.findByText('Nobody wrote to you about this item yet.')).toBeTruthy();
  });
});

describe('ListingDetail', () => {
  it('visitor: contact + save buttons, no owner actions, description keeps line breaks', () => {
    wrap(<ListingDetail listing={listing} viewer={{ ...me, id: 'u2', username: 'other' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Samsung A52' })).toBeTruthy();
    const contact = screen.getByRole('link', { name: 'Contact the seller' });
    expect(contact.getAttribute('href')).toBe(`/messages?listing=${listing.id}`);
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('Mark as sold')).toBeNull();
    expect(screen.queryByText('Edit')).toBeNull();
    expect(screen.getByText(/Very good/).className).toContain('whitespace-pre-line');
    expect(screen.getByRole('link', { name: 'kenza' }).getAttribute('href')).toBe('/u/kenza');
    // gallery: cover + thumbnails
    expect(screen.getAllByRole('button', { name: /Show photo/ })).toHaveLength(2);
  });

  it('guest: contact and save lead to the login page', () => {
    wrap(<ListingDetail listing={listing} viewer={null} />);
    expect(screen.getByRole('link', { name: 'Contact the seller' }).getAttribute('href')).toContain(
      '/login?next=',
    );
    expect(screen.getByRole('link', { name: 'Save' }).getAttribute('href')).toContain(
      '/login?next=',
    );
  });

  it('owner: edit, reserve, sold and remove; no contact button', () => {
    wrap(<ListingDetail listing={{ ...listing, isOwner: true }} viewer={me} />);
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(
      `/listings/${listing.id}/edit`,
    );
    for (const name of ['Mark as reserved', 'Mark as sold', 'Remove']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.queryByRole('link', { name: 'Contact the seller' })).toBeNull();
  });

  it('owner of a RESERVED listing can make it available again', () => {
    wrap(<ListingDetail listing={{ ...listing, isOwner: true, status: 'RESERVED' }} viewer={me} />);
    expect(screen.getByRole('button', { name: 'Make available again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as reserved' })).toBeNull();
  });

  it('owner of a SOLD listing sees it read-only with a notice and no actions', () => {
    wrap(<ListingDetail listing={{ ...listing, isOwner: true, status: 'SOLD' }} viewer={me} />);
    expect(screen.getByRole('status').textContent).toContain('This listing is sold');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });

  it('visitor on a RESERVED listing can still contact, with the Reserved badge', () => {
    wrap(<ListingDetail listing={{ ...listing, status: 'RESERVED' }} viewer={null} />);
    expect(within(document.body).getByText('Reserved')).toBeTruthy();
  });
});
