import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PackageOpen, SearchX } from 'lucide-react';
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  LISTING_GRID,
  ListingCard,
  ListingGridSkeleton,
} from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { feedKey, fetchFeed, type FeedFilters } from '../../features/listings/listings-api';

// The home feed: newest listings, one page of 24 after the other ("infinite scroll").
// - TanStack Query's useInfiniteQuery keeps the pages; `getNextPageParam` says if there is more.
// - An invisible line under the grid is watched with IntersectionObserver: when it comes near the
//   screen, the next page is loaded. The "Show more" button does the same for keyboards and for
//   browsers without the observer.
// The section heading (title + number of listings + `toolbar`, e.g. the city filter) is drawn
// here because the number comes from the first page.
interface ListingFeedProps {
  filters: FeedFilters;
  title: string;
  toolbar?: ReactNode;
}

export function ListingFeed({ filters, title, toolbar }: ListingFeedProps) {
  const { t } = useTranslation();
  const feed = useFeed(filters);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '600px 0px' }, // start loading before the visitor reaches the end
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const total = feed.data?.pages[0]?.total;
  return (
    <section aria-labelledby="home-feed" className="flex scroll-mt-20 flex-col gap-6" id="listings">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <h2 id="home-feed" className="text-2xl sm:text-3xl">
            {title}
          </h2>
          <p className="mt-1 min-h-5 text-sm text-muted" aria-live="polite">
            {total !== undefined && t('search.results', { count: total })}
          </p>
        </div>
        {toolbar}
      </div>
      <FeedBody feed={feed} filters={filters} sentinel={sentinel} />
    </section>
  );
}

function FeedBody({
  feed,
  filters,
  sentinel,
}: {
  feed: ReturnType<typeof useFeed>;
  filters: FeedFilters;
  sentinel: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation();
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  if (feed.isPending) return <ListingGridSkeleton count={12} className={LISTING_GRID} />;
  if (feed.isError) {
    return (
      <Alert tone="danger">
        {errorMessage(t, feed.error)}{' '}
        <button
          type="button"
          onClick={() => void feed.refetch()}
          className="font-semibold underline"
        >
          {t('common.retry')}
        </button>
      </Alert>
    );
  }

  const listings = feed.data.pages.flatMap((page) => page.items);
  if (listings.length === 0) {
    const filtered = filters.category !== '' || filters.city !== '' || filters.condition !== '';
    return filtered ? (
      <EmptyState
        icon={SearchX}
        title={t('search.emptyTitle')}
        text={t('home.emptyFilteredText')}
        action={<ButtonLink to="/">{t('search.clear')}</ButtonLink>}
      />
    ) : (
      <EmptyState
        icon={PackageOpen}
        title={t('home.emptyTitle')}
        text={t('home.emptyText')}
        action={<ButtonLink to="/sell">{t('home.emptyAction')}</ButtonLink>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <ul className={LISTING_GRID}>
        {listings.map((listing) => (
          <li key={listing.id}>
            <ListingCard listing={listing} />
          </li>
        ))}
      </ul>
      {isFetchingNextPage && <ListingGridSkeleton count={4} className={LISTING_GRID} />}
      <div ref={sentinel} aria-hidden="true" />
      <div className="flex justify-center">
        {hasNextPage ? (
          <Button
            variant="secondary"
            loading={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {t('home.loadMore')}
          </Button>
        ) : (
          <p className="text-sm text-muted">{t('home.feedEnd')}</p>
        )}
      </div>
    </div>
  );
}

function useFeed(filters: FeedFilters) {
  return useInfiniteQuery({
    queryKey: feedKey(filters),
    queryFn: ({ pageParam, signal }) => fetchFeed(filters, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
  });
}
