import {
  CATEGORY_KEYS,
  CITY_KEYS,
  LIMITS,
  LISTING_CONDITIONS,
  LISTING_SORTS,
  type ListingSort,
} from '@jotia/shared';

// The whole search lives in the URL (/search?q=phone&category=phones&sort=price_asc&page=2):
// Back/Forward, reload and shared links restore the exact same search. These functions are
// the only place that knows the parameter names. Everything is a string; '' = "not set".

export interface SearchFilters {
  q: string;
  category: string;
  city: string;
  condition: string;
  minPrice: string;
  maxPrice: string;
  sort: ListingSort;
  page: number;
}

export const DEFAULT_SORT: ListingSort = 'newest';
export const EMPTY_FILTERS: SearchFilters = {
  q: '',
  category: '',
  city: '',
  condition: '',
  minPrice: '',
  maxPrice: '',
  sort: DEFAULT_SORT,
  page: 1,
};

const oneOf = <T extends string>(list: readonly T[], value: string | null): T | '' =>
  list.find((item) => item === value) ?? '';

const price = (value: string | null) =>
  value !== null && /^\d{1,8}$/.test(value) && Number(value) <= LIMITS.priceMax ? value : '';

// URL → filters. A hand-edited URL with a bad value is not an error page: the bad value is ignored.
export function readFilters(params: URLSearchParams): SearchFilters {
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') ?? '').trim().slice(0, LIMITS.searchTextMax),
    category: oneOf(CATEGORY_KEYS, params.get('category')),
    city: oneOf(CITY_KEYS, params.get('city')),
    condition: oneOf(LISTING_CONDITIONS, params.get('condition')),
    minPrice: price(params.get('minPrice')),
    maxPrice: price(params.get('maxPrice')),
    sort: oneOf(LISTING_SORTS, params.get('sort')) || DEFAULT_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

// Filters → URL (and → API query: same names, so the backend gets exactly what the URL says).
// Default values are left out to keep links short.
export function writeFilters(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ['q', 'category', 'city', 'condition', 'minPrice', 'maxPrice'] as const) {
    if (filters[key] !== '') params.set(key, filters[key]);
  }
  if (filters.sort !== DEFAULT_SORT) params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

// How many of the "panel" filters are active (the text and the sort are always visible).
export function activeFilterCount(filters: SearchFilters): number {
  return [
    filters.category,
    filters.city,
    filters.condition,
    filters.minPrice,
    filters.maxPrice,
  ].filter((value) => value !== '').length;
}
