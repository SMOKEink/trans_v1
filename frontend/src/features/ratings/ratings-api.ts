import type { CreateRatingInput, Page, ProfileRatingDto, RatingDto } from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';

// Calls for ratings (one small function per route) + the query key of the profile's list.

export const profileRatingsKey = (username: string, page: number) =>
  ['profile', username, 'ratings', page] as const;

export const createRatingRequest = (listingId: string, body: CreateRatingInput) =>
  api<RatingDto>(`/listings/${listingId}/rating`, { method: 'POST', body });

export const fetchProfileRatings = (username: string, page: number) =>
  api<Page<ProfileRatingDto>>(
    `/users/${encodeURIComponent(username)}/ratings${toQueryString({ page })}`,
  );
