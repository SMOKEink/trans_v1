import { expect, test } from './fixtures';

// F07: monitoring is reachable only the way we decided. API-style checks (no page, so Grafana's own
// browser output cannot disturb the console guard).
test.describe('monitoring', () => {
  test('/metrics is never served through nginx', async ({ request }) => {
    const res = await request.get('/metrics');
    expect(res.status()).toBe(404);
  });

  test('Grafana answers through nginx at /grafana/', async ({ request }) => {
    const res = await request.get('/grafana/api/health');
    expect(res.status()).toBe(200);
    expect((await res.json()).database).toBe('ok');
  });

  test('Grafana refuses anonymous access', async ({ request }) => {
    const res = await request.get('/grafana/api/search');
    expect(res.status()).toBe(401);
  });
});
