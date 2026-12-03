import type {
  BuyerCandidateDto,
  CreateListingInput,
  ListingCardDto,
  ListingDetailDto,
  ListingPhotoDto,
  ListingStatus,
  Page,
  UpdateListingInput,
} from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';
import { uploadWithProgress } from '../../lib/upload';

// Calls to /api/listings/* and /api/me/* (one small function per route) + the query keys.

export const listingKey = (id: string) => ['listing', id] as const;
export const myListingsKey = (status: ListingStatus, page: number) =>
  ['listings', 'mine', status, page] as const;
export const myFavoritesKey = (page: number) => ['listings', 'favorites', page] as const;

export const fetchListing = (id: string) => api<ListingDetailDto>(`/listings/${id}`);

export const fetchMyListings = (status: ListingStatus, page: number) =>
  api<Page<ListingCardDto>>(`/me/listings${toQueryString({ status, page })}`);

export const fetchMyFavorites = (page: number) =>
  api<Page<ListingCardDto>>(`/me/favorites${toQueryString({ page })}`);

export const createListingRequest = (body: CreateListingInput) =>
  api<ListingDetailDto>('/listings', { method: 'POST', body });

export const updateListingRequest = (id: string, body: UpdateListingInput) =>
  api<ListingDetailDto>(`/listings/${id}`, { method: 'PATCH', body });

export const reserveRequest = (id: string) =>
  api<ListingDetailDto>(`/listings/${id}/reserve`, { method: 'POST' });

export const makeAvailableRequest = (id: string) =>
  api<ListingDetailDto>(`/listings/${id}/make-available`, { method: 'POST' });

export const sellRequest = (id: string, buyerId: string | null) =>
  api<ListingDetailDto>(`/listings/${id}/sell`, { method: 'POST', body: { buyerId } });

export const fetchBuyerCandidates = (id: string) =>
  api<{ items: BuyerCandidateDto[] }>(`/listings/${id}/buyer-candidates`);

export const removeListingRequest = (id: string) =>
  api<void>(`/listings/${id}`, { method: 'DELETE' });

export const setFavoriteRequest = (id: string, favorite: boolean) =>
  api<void>(`/listings/${id}/favorite`, { method: favorite ? 'PUT' : 'DELETE' });

export const uploadPhotoRequest = (
  id: string,
  file: File,
  onProgress: (percent: number) => void,
) => {
  const form = new FormData();
  form.append('photo', file);
  return uploadWithProgress<ListingPhotoDto>(`/listings/${id}/photos`, form, { onProgress });
};

export const deletePhotoRequest = (id: string, photoId: string) =>
  api<void>(`/listings/${id}/photos/${photoId}`, { method: 'DELETE' });

// Home feed: newest listings, optionally in one category, city and/or condition, page by page
// (the home loads the next page when the visitor scrolls to the end of the grid).
export const FEED_PAGE_SIZE = 24;
export interface FeedFilters {
  category: string; // '' = all categories
  city: string; // '' = all of Morocco
  condition: string; // '' = all conditions
}
export const feedKey = (filters: FeedFilters) => ['listings', 'feed', filters] as const;

export const fetchFeed = (filters: FeedFilters, page: number, signal?: AbortSignal) =>
  api<Page<ListingCardDto>>(
    `/listings${toQueryString({ ...filters, page, pageSize: FEED_PAGE_SIZE })}`,
    { signal },
  );
