import { expect } from 'vitest';
import type { Test } from 'supertest';

// "Garbage input" test (definition of done): throws many kinds of bad data at a route and checks
// the answer is ALWAYS a clean 4xx with our error format — never a 500, never a crash.
//
//   await expectGarbageRejected((body) => api(cookie).post('/api/listings').send(body));
export const GARBAGE_BODIES: unknown[] = [
  null,
  [],
  'just a string',
  12345,
  true,
  {},
  { unknownField: 'x' },
  { __proto__: { admin: true } },
  { constructor: { prototype: { admin: true } } },
  { a: { b: { c: { d: { e: { f: 'deep' } } } } } },
  { title: 'x'.repeat(100_000) },
  { title: 123, price: 'abc', id: '1 OR 1=1' },
  { title: null, price: -1, page: -5 },
  { title: ['array'], price: { $gt: 0 } },
  { email: "' OR 1=1 --", password: { $ne: null } },
  { text: '\u0000￿\ud800' },
];

export async function expectGarbageRejected(send: (body: unknown) => Test) {
  for (const body of GARBAGE_BODIES) {
    const res = await send(body);
    expect(
      res.status,
      `body ${JSON.stringify(body)?.slice(0, 80)} → ${res.status}`,
    ).toBeGreaterThanOrEqual(400);
    expect(res.status, `body ${JSON.stringify(body)?.slice(0, 80)} → ${res.status}`).toBeLessThan(
      500,
    );
    expect(res.body?.error?.code, 'error code present').toEqual(expect.any(String));
  }
}

// Same idea for query strings (GET routes).
export const GARBAGE_QUERIES: Record<string, string>[] = [
  { page: '-1' },
  { page: 'abc' },
  { pageSize: '100000' },
  { unknown: 'x' },
  { page: '1e400' },
  { q: 'x'.repeat(10_000) },
];

export async function expectGarbageQueryRejected(send: (query: Record<string, string>) => Test) {
  for (const query of GARBAGE_QUERIES) {
    const res = await send(query);
    expect(res.status, `query ${JSON.stringify(query).slice(0, 80)}`).toBeGreaterThanOrEqual(400);
    expect(res.status, `query ${JSON.stringify(query).slice(0, 80)}`).toBeLessThan(500);
  }
}
