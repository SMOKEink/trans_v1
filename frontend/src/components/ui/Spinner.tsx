import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LoaderCircle } from 'lucide-react';

// Small turning circle: ONLY inside buttons that are working (Button `loading`).
// Content that loads shows skeletons instead (below): the page keeps its shape, nothing jumps.
export function Spinner({ className = 'size-6', label }: { className?: string; label?: string }) {
  const { t } = useTranslation();
  return (
    <span role="status" className="inline-flex">
      <LoaderCircle aria-hidden="true" className={`animate-spin ${className}`} />
      <span className="sr-only">{label ?? t('ui.loading')}</span>
    </span>
  );
}

// Grey block shown while content loads (keeps the layout from jumping).
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-line/70 ${className}`} />;
}

// The wrapper of every skeleton group: says "Loading" once to screen readers.
function Loading({ className = '', children }: { className?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div aria-busy="true" className={className}>
      <span className="sr-only">{t('ui.loading')}</span>
      {children}
    </div>
  );
}

// The one grid of listing cards (home, search, favorites, my listings, profile): 2 columns on
// phones, then 3 and 4.
export const LISTING_GRID = 'grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4';

// Placeholder of a grid of listing cards, same shape as ListingCard (bordered box, 4:3 photo,
// then price, title and "city · time").
export function ListingGridSkeleton({
  count = 8,
  className = LISTING_GRID,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <Loading className={className}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-md border border-line bg-white">
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-3.5">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="mt-2 h-3 w-1/2" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

// Placeholder of a list of rows with an avatar (messages, notifications, friends, ratings).
export function RowsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <Loading className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-md border border-line bg-white p-4"
        >
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

// Placeholder of a whole page (lazy page loading, listing page, profile, edit form).
export function PageSkeleton() {
  return (
    <Loading className="flex flex-col gap-4 py-4">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-4 w-1/2" />
      <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
        <Skeleton className="aspect-[4/3] w-full rounded-md" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </Loading>
  );
}
