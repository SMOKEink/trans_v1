import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrentUserDto, Page, ReportDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import { ToastProvider } from '../src/components/toast/ToastProvider';
import { CURRENT_USER_KEY } from '../src/lib/current-user';
import { ReportButton } from '../src/features/reports/ReportDialog';
import ModerationPage from '../src/features/moderation/ModerationPage';

// jsdom does not implement the native <dialog> methods: a minimal stand-in.
HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open');
};

const moderator: CurrentUserDto = {
  id: 'u1',
  username: 'kenza',
  email: 'k@example.com',
  authProvider: 'EMAIL',
  role: 'MODERATOR',
  language: 'EN',
  bio: '',
  avatarUrl: null,
  twoFactorEnabled: false,
  createdAt: '2026-01-01T00:00:00Z',
};

const listingReport = (flags: Partial<ReportDto['flags']>): ReportDto => ({
  id: '11111111-1111-4111-8111-111111111111',
  reason: 'SCAM',
  comment: 'looks fake',
  status: 'OPEN',
  createdAt: '2026-03-01T00:00:00Z',
  reporter: { id: 'r1', username: 'reporter' },
  target: {
    type: 'listing',
    listing: {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Old bike',
      status: 'SOLD',
      sellerId: 's1',
      sellerUsername: 'seller',
      thumbUrl: null,
    },
  },
  otherOpenReports: 2,
  handledBy: null,
  handledAt: null,
  resolutionNote: null,
  flags: { canRemoveListing: false, canBanUser: false, ...flags },
});

function fakeServer(items: ReportDto[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url} ${init?.body ?? ''}`.trim());
      if (method === 'POST' && url.includes('/api/reports')) {
        return Promise.resolve(new Response(JSON.stringify({ id: 'x' }), { status: 201 }));
      }
      if (method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
      const page: Page<ReportDto> = { items, page: 1, pageSize: 20, total: items.length };
      return Promise.resolve(new Response(JSON.stringify(page), { status: 200 }));
    }),
  );
  return calls;
}

const wrap = (node: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(CURRENT_USER_KEY, moderator);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>{node}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

describe('Moderation queue: actions follow the flags', () => {
  it('no flag: only Resolve / Dismiss, with the "other reports" hint', async () => {
    fakeServer([listingReport({})]);
    wrap(<ModerationPage />);
    expect(await screen.findByText('looks fake')).toBeTruthy();
    expect(screen.getByText('Other open reports on this: 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove the listing' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ban the user' })).toBeNull();
  });

  it('canRemoveListing: the remove dialog is prefilled, requires a reason and posts it with the report id', async () => {
    const calls = fakeServer([listingReport({ canRemoveListing: true })]);
    wrap(<ModerationPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the listing' }));
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByLabelText('Reason') as HTMLTextAreaElement;
    expect(reason.value).toBe('Scam');
    fireEvent.change(reason, { target: { value: '   ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove the listing' }));
    expect(await within(dialog).findByText('Required.')).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
    fireEvent.change(reason, { target: { value: 'Fake item' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove the listing' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.includes('POST /api/mod/listings/22222222-2222-4222-8222-222222222222/remove') &&
            c.includes('"reason":"Fake item"') &&
            c.includes('"reportId":"11111111-1111-4111-8111-111111111111"'),
        ),
      ).toBe(true),
    );
  });

  it('an empty queue shows the empty state', async () => {
    fakeServer([]);
    wrap(<ModerationPage />);
    expect(await screen.findByText('No open report. Well done!')).toBeTruthy();
  });
});

describe('Report dialog', () => {
  it('OTHER needs a comment; a valid report is posted with exactly one target', async () => {
    const calls = fakeServer([]);
    wrap(<ReportButton target={{ listingId: '22222222-2222-4222-8222-222222222222' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByLabelText(/^Other/));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send the report' }));
    expect(await within(dialog).findByText('Required.')).toBeTruthy();
    expect(calls).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText(/Details/), { target: { value: 'weird' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send the report' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toContain('"listingId":"22222222-2222-4222-8222-222222222222"');
    expect(calls[0]).toContain('"reason":"OTHER"');
    expect(calls[0]).not.toContain('targetUserId');
    expect(await screen.findByText('Thanks, our moderators will review it.')).toBeTruthy();
  });

  it('the reasons are translated (Arabic)', async () => {
    fakeServer([]);
    await changeLanguage('ar');
    wrap(<ReportButton target={{ targetUserId: '33333333-3333-4333-8333-333333333333' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'الإبلاغ عن هذا المستخدم' }));
    const dialog = await screen.findByRole('dialog');
    for (const label of ['احتيال', 'غرض ممنوع', 'محتوى مسيء', 'سبب آخر']) {
      expect(within(dialog).getByText(label)).toBeTruthy();
    }
  });

  it('FORBIDDEN_ITEM links to the terms', async () => {
    fakeServer([]);
    wrap(<ReportButton target={{ listingId: '22222222-2222-4222-8222-222222222222' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('link')).toBeNull();
    fireEvent.click(within(dialog).getByLabelText(/^Forbidden item/));
    expect(
      within(dialog)
        .getByRole('link', { name: /forbidden items/ })
        .getAttribute('href'),
    ).toBe('/terms');
  });
});
