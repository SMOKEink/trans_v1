import type { ListingCardDto, Page } from '@jotia/shared';
import { api } from '../../lib/api';
import { writeFilters, type SearchFilters } from './search-params';

// GET /api/listings with the filters. `signal` lets TanStack Query CANCEL the request when the
// filters change before the answer arrives (an outdated answer can never overwrite a newer one).
export const searchKey = (filters: SearchFilters) => ['listings', 'search', filters] as const;

export function fetchSearch(filters: SearchFilters, signal: AbortSignal) {
  const query = writeFilters(filters).toString();
  return api<Page<ListingCardDto>>(`/listings${query ? `?${query}` : ''}`, { signal });
}
