import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, toQueryString } from '../src/lib/api';

function respond(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('api()', () => {
  it('returns the JSON of a successful answer and sends JSON bodies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await api('/things', { method: 'POST', body: { a: 1 } })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/things');
    expect(init.body).toBe('{"a":1}');
    expect(init.credentials).toBe('same-origin');
  });

  it('throws ApiError with the server code and fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        respond(400, {
          error: { code: 'VALIDATION_FAILED', message: 'x', fields: { title: 'REQUIRED' } },
        }),
      ),
    );
    await expect(api('/things')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      fields: { title: 'REQUIRED' },
    });
  });

  it('retries once quietly on 503', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(503, { error: { code: 'SERVICE_UNAVAILABLE', message: '' } }))
      .mockResolvedValueOnce(respond(200, { ok: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await api('/x')).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('turns a network failure into the NETWORK code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await api('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('NETWORK');
  });

  it('returns undefined for 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    expect(await api('/x', { method: 'DELETE' })).toBeUndefined();
  });
});

describe('toQueryString()', () => {
  it('skips empty values', () => {
    expect(toQueryString({ q: 'vélo', page: 2, city: '', x: undefined })).toBe(
      '?q=v%C3%A9lo&page=2',
    );
    expect(toQueryString({})).toBe('');
  });
});
