import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

// Server data cache (TanStack Query). A failed request is retried once only for network
// problems / server errors, never for 4xx answers (they will not change by retrying).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) =>
        failureCount < 1 &&
        (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
    mutations: { retry: false },
  },
});
