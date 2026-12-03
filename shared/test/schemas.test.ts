import { describe, expect, it } from 'vitest';
import {
  CATEGORY_KEYS,
  CITY_KEYS,
  NOTIFICATION_TYPES,
  idParamsSchema,
  notificationDataSchemas,
  paginationSchema,
  text,
} from '../src';

describe('paginationSchema', () => {
  it('uses defaults and coerces query strings', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(paginationSchema.parse({ page: '3', pageSize: '50' })).toEqual({
      page: 3,
      pageSize: 50,
    });
  });

  it('refuses bad values and unknown fields with codes', () => {
    const result = paginationSchema.safeParse({ page: '0', pageSize: '51', extra: 'x' });
    expect(result.success).toBe(false);
    const messages = result.error!.issues.map((issue) => issue.message);
    expect(messages).toEqual(
      expect.arrayContaining(['TOO_SMALL:1', 'TOO_BIG:50', 'UNKNOWN_FIELD']),
    );
  });

  it('refuses non-numbers', () => {
    expect(paginationSchema.safeParse({ page: 'abc' }).success).toBe(false);
  });
});

describe('small helpers', () => {
  it('idParamsSchema accepts only UUIDs', () => {
    expect(idParamsSchema.safeParse({ id: '7d9f8b1e-6a42-4c3b-9b8e-2f1a0c4d5e6f' }).success).toBe(
      true,
    );
    expect(idParamsSchema.safeParse({ id: '1 OR 1=1' }).success).toBe(false);
  });

  it('text() trims, and whitespace-only is too short', () => {
    expect(text(1, 5).parse('  hi  ')).toBe('hi');
    expect(text(1, 5).safeParse('   ').success).toBe(false);
  });
});

describe('fixed lists', () => {
  it('have the expected sizes and no duplicates', () => {
    expect(CATEGORY_KEYS).toHaveLength(14);
    expect(CITY_KEYS).toHaveLength(41);
    expect(new Set(CITY_KEYS).size).toBe(CITY_KEYS.length);
  });

  it('every notification type has a data schema', () => {
    for (const type of NOTIFICATION_TYPES) {
      expect(notificationDataSchemas[type]).toBeDefined();
    }
    expect(
      notificationDataSchemas.LISTING_PRICE_CHANGED.safeParse({
        listingId: '7d9f8b1e-6a42-4c3b-9b8e-2f1a0c4d5e6f',
        listingTitle: 'Vélo',
        oldPrice: 1000,
        newPrice: 800,
      }).success,
    ).toBe(true);
  });
});
