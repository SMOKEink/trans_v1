import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './helpers/http';
import { loggedInUser } from './helpers/factories';
import { resetAuthRateLimits } from '../src/modules/auth/limits';
import { registry } from '../src/lib/metrics';

beforeEach(() => resetAuthRateLimits());

// Reads one counter value from the registry text output (0 when the series does not exist yet).
async function counterValue(name: string): Promise<number> {
  const text = await registry.metrics();
  const line = text.split('\n').find((l) => l.startsWith(`${name} `));
  return line ? Number(line.split(' ')[1]) : 0;
}

describe('F07 metrics', () => {
  it('labels requests with the route PATTERN, never the real URL or an ID', async () => {
    const { cookie, session } = await loggedInUser();
    const res = await api(cookie).delete(`/api/auth/sessions/${session.id}`);
    expect(res.status).toBeLessThan(500);

    const text = await registry.metrics();
    expect(text).toMatch(
      /http_requests_total\{method="DELETE",route="\/api\/auth\/sessions\/:id",status="\d+"\}/,
    );
    expect(text).toContain('http_request_duration_seconds_bucket');
    expect(text).not.toContain(session.id); // no real ID in any label
  });

  it('labels unknown routes "unmatched" (no URL in the label)', async () => {
    await api().get('/api/definitely/not/here-123');
    const text = await registry.metrics();
    expect(text).toMatch(/http_requests_total\{method="GET",route="unmatched",status="404"\}/);
    expect(text).not.toContain('not/here-123');
  });

  it('does not count the health check', async () => {
    await api().get('/api/health');
    expect(await registry.metrics()).not.toContain('route="/api/health"');
  });

  it('counts a failed login', async () => {
    const before = await counterValue('jotia_failed_logins_total');
    const res = await api()
      .post('/api/auth/login')
      .send({ email: 'nobody@test.ma', password: 'wrong-password!' });
    expect(res.status).toBe(401);
    expect(await counterValue('jotia_failed_logins_total')).toBe(before + 1);
  });

  it('counts a signup', async () => {
    const before = await counterValue('jotia_signups_total');
    const res = await api().post('/api/auth/signup').send({
      email: 'metrics.signup@test.ma',
      username: 'metricssignup',
      password: 'secret-pass!',
      language: 'EN',
    });
    expect(res.status).toBe(201);
    expect(await counterValue('jotia_signups_total')).toBe(before + 1);
  });
});
