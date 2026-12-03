import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StatusDto } from '@jotia/shared';
import { changeLanguage } from '../src/i18n';
import StatusPage from '../src/features/status/StatusPage';

function serve(body: StatusDto | null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        body
          ? new Response(JSON.stringify(body), { status: 200 })
          : new Response('{}', { status: 503 }),
      ),
    ),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StatusPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('en');
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();

describe('StatusPage', () => {
  it('shows everything working with a recent backup (no warning)', async () => {
    serve({
      backend: 'ok',
      database: 'ok',
      liveConnections: 1234,
      lastBackup: { finishedAt: hoursAgo(3), sizeBytes: 2 * 1024 * 1024 },
    });
    renderPage();
    expect(await screen.findAllByText('Working')).toHaveLength(2);
    expect(screen.getByText('1,234')).toBeTruthy();
    expect(screen.getByText(/3 hours ago/)).toBeTruthy();
    expect(screen.queryByText(/Warning/)).toBeNull();
  });

  it('warns when the last backup is older than 2 days, in Arabic', async () => {
    await changeLanguage('ar');
    serve({
      backend: 'ok',
      database: 'ok',
      liveConnections: 0,
      lastBackup: { finishedAt: hoursAgo(80), sizeBytes: 1000 },
    });
    renderPage();
    expect(await screen.findByText(/تنبيه: آخر نسخة احتياطية/)).toBeTruthy();
    expect(screen.getAllByText('يعمل')).toHaveLength(2);
  });

  it('warns when there is no backup, and says the database is not working by word + icon', async () => {
    serve({ backend: 'ok', database: 'error', liveConnections: 0, lastBackup: null });
    renderPage();
    expect(await screen.findByText('Not working')).toBeTruthy();
    expect(screen.getByText('No successful backup yet')).toBeTruthy();
    expect(screen.getByText(/no backup has been made yet/)).toBeTruthy();
  });

  it('shows an error card when the status cannot be loaded', async () => {
    serve(null);
    renderPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
