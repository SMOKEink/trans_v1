import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeSearchText } from '@jotia/shared';
import { api } from './helpers/http';
import { resetDatabase } from './helpers/db';
import { createUser } from './helpers/factories';
import { expectGarbageQueryRejected } from './helpers/garbage';
import { prisma } from '../src/lib/db';
import { escapeLike, searchWords } from '../src/modules/listings/search';

type Condition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR';
interface Spec {
  title: string;
  description?: string;
  price?: number;
  categoryKey?: string;
  cityKey?: string;
  condition?: Condition;
  status?: 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'REMOVED';
  createdAt?: Date;
}

let sellerId: string;
beforeEach(async () => {
  await resetDatabase();
  sellerId = (await createUser()).id;
});

async function make(spec: Spec, owner = sellerId) {
  const description = spec.description ?? 'description';
  return prisma.listing.create({
    data: {
      sellerId: owner,
      title: spec.title,
      description,
      price: spec.price ?? 100,
      negotiable: false,
      condition: spec.condition ?? 'GOOD',
      categoryKey: spec.categoryKey ?? 'other',
      cityKey: spec.cityKey ?? 'rabat',
      status: spec.status ?? 'AVAILABLE',
      searchText: normalizeSearchText(`${spec.title} ${description}`),
      ...(spec.createdAt ? { createdAt: spec.createdAt } : {}),
    },
  });
}

const search = (query: object = {}) => api().get('/api/listings').query(query);
const titles = (body: { items: { title: string }[] }) => body.items.map((i) => i.title);

describe('F08 search: text', () => {
  it('guests can search; matches ignore case and French accents', async () => {
    await make({ title: 'Téléphone Samsung' });
    await make({ title: 'Vélo' });
    for (const q of ['telephone', 'TELEPHONE', 'Téléphone', 'téléph']) {
      const res = await search({ q });
      expect(res.status).toBe(200);
      expect(titles(res.body), q).toEqual(['Téléphone Samsung']);
    }
  });

  it('matches Arabic variants and ignores tashkeel', async () => {
    await make({ title: 'هاتف أحمد' });
    await make({ title: 'مدرسة' });
    expect(titles((await search({ q: 'احمد' })).body)).toEqual(['هاتف أحمد']);
    expect(titles((await search({ q: 'أَحْمَد' })).body)).toEqual(['هاتف أحمد']);
    expect(titles((await search({ q: 'مدرسه' })).body)).toEqual(['مدرسة']);
  });

  it('looks in the description too, and every word must match (AND)', async () => {
    await make({ title: 'Bike', description: 'red mountain frame' });
    await make({ title: 'Bike', description: 'blue road frame' });
    expect((await search({ q: 'bike red' })).body.total).toBe(1);
    expect((await search({ q: '  red   MOUNTAIN ' })).body.total).toBe(1);
    expect((await search({ q: 'bike green' })).body.total).toBe(0);
  });

  it('an empty or blank q means "no text filter"', async () => {
    await make({ title: 'A' });
    expect((await search({ q: '' })).body.total).toBe(1);
    expect((await search({ q: '   ' })).body.total).toBe(1);
  });

  it('treats %, _ and backslash literally (not as LIKE wildcards)', async () => {
    await make({ title: '100% cotton_shirt' });
    await make({ title: 'plain shirt' });
    await make({ title: 'back\\slash' });
    expect(titles((await search({ q: '%' })).body)).toEqual(['100% cotton_shirt']);
    expect(titles((await search({ q: '_' })).body)).toEqual(['100% cotton_shirt']);
    expect(titles((await search({ q: '100%' })).body)).toEqual(['100% cotton_shirt']);
    expect(titles((await search({ q: 'cotton_shirt' })).body)).toEqual(['100% cotton_shirt']);
    expect((await search({ q: 'cotton-shirt' })).body.total).toBe(0); // "_" is not a dash
    expect((await search({ q: 'pl_in' })).body.total).toBe(0); // "_" is not "any letter"
    expect(titles((await search({ q: '\\' })).body)).toEqual(['back\\slash']);
  });

  it('helpers: escapeLike and searchWords', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
    expect(searchWords(' Téléphone  A52 ')).toEqual(['telephone', 'a52']);
    expect(searchWords(undefined)).toEqual([]);
  });

  it('the trigram index exists (planner choice on tiny data is not asserted)', async () => {
    const rows = await prisma.$queryRawUnsafe<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'Listing' AND indexname = 'Listing_searchText_trgm_idx'`,
    );
    expect(rows).toHaveLength(1); // to see it used on real data: EXPLAIN ANALYZE, see docs/learn/part3/search.md
  });
});

describe('F08 search: filters', () => {
  beforeEach(async () => {
    await make({
      title: 'phone A',
      categoryKey: 'phones',
      cityKey: 'casablanca',
      condition: 'NEW',
      price: 1000,
    });
    await make({
      title: 'phone B',
      categoryKey: 'phones',
      cityKey: 'rabat',
      condition: 'GOOD',
      price: 500,
    });
    await make({
      title: 'sofa',
      categoryKey: 'furniture',
      cityKey: 'casablanca',
      condition: 'GOOD',
      price: 2000,
    });
  });

  it('each filter alone', async () => {
    expect((await search({ category: 'phones' })).body.total).toBe(2);
    expect((await search({ city: 'casablanca' })).body.total).toBe(2);
    expect((await search({ condition: 'GOOD' })).body.total).toBe(2);
    expect((await search({ condition: 'NEW' })).body.total).toBe(1);
  });

  it('filters combine (AND) with text', async () => {
    const res = await search({
      q: 'phone',
      city: 'casablanca',
      condition: 'NEW',
      category: 'phones',
    });
    expect(titles(res.body)).toEqual(['phone A']);
    expect((await search({ q: 'sofa', category: 'phones' })).body.total).toBe(0);
  });

  it('price range includes both edges', async () => {
    const both = await search({ minPrice: '500', maxPrice: '1000', sort: 'price_asc' });
    expect(titles(both.body)).toEqual(['phone B', 'phone A']);
    expect((await search({ minPrice: '501' })).body.total).toBe(2);
    expect((await search({ maxPrice: '499' })).body.total).toBe(0);
    expect((await search({ minPrice: '1000', maxPrice: '1000' })).body.total).toBe(1);
    expect((await search({ minPrice: '0' })).body.total).toBe(3);
  });

  it('min > max is a 400 with a field error', async () => {
    const res = await search({ minPrice: '10', maxPrice: '5' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.maxPrice).toBe('PRICE_RANGE');
  });
});

describe('F08 search: visibility', () => {
  it('never returns sold, removed, banned or deleted sellers; reserved is shown', async () => {
    const banned = await createUser();
    const deleted = await createUser();
    await prisma.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    await prisma.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    await make({ title: 'item ok' });
    await make({ title: 'item reserved', status: 'RESERVED' });
    await make({ title: 'item sold', status: 'SOLD' });
    await make({ title: 'item removed', status: 'REMOVED' });
    await make({ title: 'item banned' }, banned.id);
    await make({ title: 'item deleted' }, deleted.id);
    const res = await search({ q: 'item', sort: 'price_asc' });
    expect(titles(res.body).sort()).toEqual(['item ok', 'item reserved']);
    expect(res.body.total).toBe(2);
    expect(res.body.items[0].searchText).toBeUndefined();
  });
});

describe('F08 search: sorts and pagination', () => {
  it('newest (default), price_asc, price_desc', async () => {
    await make({ title: 'old', price: 300, createdAt: new Date('2026-01-01') });
    await make({ title: 'mid', price: 100, createdAt: new Date('2026-02-01') });
    await make({ title: 'new', price: 200, createdAt: new Date('2026-03-01') });
    expect(titles((await search()).body)).toEqual(['new', 'mid', 'old']);
    expect(titles((await search({ sort: 'newest' })).body)).toEqual(['new', 'mid', 'old']);
    expect(titles((await search({ sort: 'price_asc' })).body)).toEqual(['mid', 'new', 'old']);
    expect(titles((await search({ sort: 'price_desc' })).body)).toEqual(['old', 'new', 'mid']);
  });

  it.each(['newest', 'price_asc', 'price_desc'])(
    'paging through equal prices and dates (%s) never repeats or skips a listing',
    async (sort) => {
      const same = new Date('2026-05-05');
      for (let i = 0; i < 7; i += 1) await make({ title: `same ${i}`, price: 50, createdAt: same });
      const seen: string[] = [];
      for (let page = 1; page <= 4; page += 1) {
        const res = await search({ sort, page: String(page), pageSize: '2' });
        expect(res.body.total).toBe(7);
        seen.push(...res.body.items.map((i: { id: string }) => i.id));
      }
      expect(seen).toHaveLength(7);
      expect(new Set(seen).size).toBe(7);
    },
  );

  it('pagination: total, page size, beyond the last page', async () => {
    for (let i = 0; i < 5; i += 1) await make({ title: `n${i}`, price: i });
    const res = await search({ pageSize: '2', page: '3', sort: 'price_asc' });
    expect(res.body).toMatchObject({ page: 3, pageSize: 2, total: 5 });
    expect(titles(res.body)).toEqual(['n4']);
    const empty = await search({ page: '9' });
    expect(empty.status).toBe(200);
    expect(empty.body.items).toEqual([]);
    expect(empty.body.total).toBe(5);
    expect((await search()).body.pageSize).toBe(20);
  });
});

describe('F08 search: garbage input', () => {
  it('rejects garbage queries with a 4xx', async () => {
    await expectGarbageQueryRejected((query) => api().get('/api/listings').query(query));
  });

  it.each([
    { sort: '; DROP TABLE "Listing"' },
    { sort: 'price' },
    { sort: 'createdAt' },
    { category: 'nope' },
    { city: 'paris' },
    { condition: 'BROKEN' },
    { minPrice: '-1' },
    { minPrice: '1e9' },
    { minPrice: '10000001' },
    { minPrice: '1.5' },
    { minPrice: '' },
    { minPrice: 'abc' },
    { maxPrice: '99999999999' },
    { q: 'x'.repeat(101) },
    { pageSize: '0' },
    { pageSize: '51' },
    { page: '0' },
    { admin: 'true' },
    { 'q[a]': 'b' },
  ])('refuses %j with 400', async (query) => {
    const res = await search(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('refuses repeated params and arrays (never a 500)', async () => {
    for (const query of [
      { q: ['a', 'b'] },
      { sort: ['newest', 'price_asc'] },
      { minPrice: ['1', '2'] },
      { page: ['1', '2'] },
      { category: ['phones', 'kids'] },
    ]) {
      const res = await search(query);
      expect(res.status, JSON.stringify(query)).toBe(400);
    }
    const res = await api().get('/api/listings?q[]=a&minPrice[]=5&city[x][y]=z');
    expect(res.status).toBe(400);
  });

  it('accepts a 100-character q and odd but valid text', async () => {
    expect((await search({ q: 'x'.repeat(100) })).status).toBe(200);
    expect((await search({ q: "'; DROP TABLE x; --" })).status).toBe(200);
    expect((await search({ q: 'a\u0000b' })).status).toBe(400); // NUL: refused, never a 500
  });
});
