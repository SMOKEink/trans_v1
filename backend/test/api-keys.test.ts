import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { expectGarbageRejected } from './helpers/garbage';
import { loggedInUser } from './helpers/factories';
import { prisma } from '../src/lib/db';
import { sha256 } from '../src/lib/crypto';

beforeEach(resetDatabase);

describe('F06 POST /api/api-keys', () => {
  it('creates a key: secret shown once, only its hash stored', async () => {
    const { user, cookie } = await loggedInUser();
    const res = await api(cookie).post('/api/api-keys').send({ name: '  My script ' });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.key).toMatch(/^jotia_[A-Za-z0-9_-]{43}$/);
    expect(res.body.apiKey).toMatchObject({ name: 'My script', lastUsedAt: null, revokedAt: null });
    expect(res.body.apiKey.prefix).toBe(res.body.key.slice(0, 12));
    expect(res.body.apiKey).not.toHaveProperty('keyHash');

    const row = await prisma.apiKey.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.keyHash).toBe(sha256(res.body.key));
    expect(JSON.stringify(row)).not.toContain(res.body.key); // the secret is nowhere in the database
    // The security alert exists.
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: user.id, type: 'API_KEY_CREATED' },
    });
    expect(notification.data).toEqual({ name: 'My script' });
  });

  it('needs a login, and an Origin when a cookie is used', async () => {
    expect((await api().post('/api/api-keys').send({ name: 'x' })).status).toBe(401);
    const { cookie } = await loggedInUser();
    const res = await api(cookie).post('/api/api-keys').set('Origin', 'https://evil.example').send({
      name: 'x',
    });
    expect(res.status).toBe(403);
  });

  it('refuses a bad name and unknown fields', async () => {
    const { cookie } = await loggedInUser();
    for (const body of [
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(51) },
      { name: 'a', extra: 1 },
    ]) {
      const res = await api(cookie).post('/api/api-keys').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('garbage bodies give a clean 4xx', async () => {
    const { cookie } = await loggedInUser();
    await expectGarbageRejected((body) =>
      api(cookie)
        .post('/api/api-keys')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body)),
    );
  });

  it('allows 3 active keys, the 4th is 409 API_KEY_LIMIT; a revoked key frees a slot', async () => {
    const { cookie } = await loggedInUser();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await api(cookie)
        .post('/api/api-keys')
        .send({ name: `k${i}` });
      expect(res.status).toBe(201);
      ids.push(res.body.apiKey.id);
    }
    const fourth = await api(cookie).post('/api/api-keys').send({ name: 'k4' });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe('API_KEY_LIMIT');

    expect((await api(cookie).delete(`/api/api-keys/${ids[0]}`)).status).toBe(204);
    expect((await api(cookie).post('/api/api-keys').send({ name: 'k5' })).status).toBe(201);
  });

  it('5 parallel creations with 0 keys: exactly 3 succeed', async () => {
    const { user, cookie } = await loggedInUser();
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        api(cookie)
          .post('/api/api-keys')
          .send({ name: `p${i}` }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 201, 409, 409]);
    expect(await prisma.apiKey.count({ where: { userId: user.id } })).toBe(3);
  });
});

describe('F06 GET /api/api-keys', () => {
  it('lists only my keys (revoked ones included), never a hash', async () => {
    const me = await loggedInUser();
    const other = await loggedInUser();
    const mine = await api(me.cookie).post('/api/api-keys').send({ name: 'mine' });
    await api(other.cookie).post('/api/api-keys').send({ name: 'theirs' });
    const res = await api(me.cookie).get('/api/api-keys');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toEqual(mine.body.apiKey);
    expect(JSON.stringify(res.body)).not.toContain('keyHash');
    expect((await api().get('/api/api-keys')).status).toBe(401);
  });
});

describe('F06 DELETE /api/api-keys/:id', () => {
  it('revokes (row kept), notifies, and is idempotent', async () => {
    const { user, cookie } = await loggedInUser();
    const created = await api(cookie).post('/api/api-keys').send({ name: 'old' });
    const id = created.body.apiKey.id as string;
    expect((await api(cookie).delete(`/api/api-keys/${id}`)).status).toBe(204);
    const row = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(row.revokedAt).not.toBeNull();
    expect((await api(cookie).delete(`/api/api-keys/${id}`)).status).toBe(204);
    expect(
      await prisma.notification.count({ where: { userId: user.id, type: 'API_KEY_REVOKED' } }),
    ).toBe(1);
    const list = await api(cookie).get('/api/api-keys');
    expect(list.body.items[0].revokedAt).not.toBeNull();
  });

  it("someone else's key or an unknown id is 404, a bad id is 400", async () => {
    const owner = await loggedInUser();
    const thief = await loggedInUser();
    const created = await api(owner.cookie).post('/api/api-keys').send({ name: 'x' });
    const res = await api(thief.cookie).delete(`/api/api-keys/${created.body.apiKey.id}`);
    expect(res.status).toBe(404);
    expect(
      (await prisma.apiKey.findUniqueOrThrow({ where: { id: created.body.apiKey.id } })).revokedAt,
    ).toBeNull();
    const unknown = await api(thief.cookie).delete(
      '/api/api-keys/00000000-0000-4000-8000-000000000000',
    );
    expect(unknown.status).toBe(404);
    expect((await api(thief.cookie).delete('/api/api-keys/not-a-uuid')).status).toBe(400);
    expect((await api().delete(`/api/api-keys/${created.body.apiKey.id}`)).status).toBe(401);
  });
});
