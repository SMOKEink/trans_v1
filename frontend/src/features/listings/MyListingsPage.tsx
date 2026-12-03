import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PackageOpen } from 'lucide-react';
import { LISTING_STATUSES, type ListingStatus } from '@jotia/shared';
import { ButtonLink, EmptyState, Pagination, Tabs, ListingGridSkeleton } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { ListingGrid } from './ListingGrid';
import { RequireLogin } from './RequireLogin';
import { fetchMyListings, myListingsKey } from './listings-api';

// /me/listings — my listings in every state, one tab per status (SOLD / REMOVED are read-only).
export default function MyListingsPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.myListings'));
  return <RequireLogin>{() => <MyListings />}</RequireLogin>;
}

function MyListings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ListingStatus>('AVAILABLE');
  const [page, setPage] = useState(1);
  const { data, error } = useQuery({
    queryKey: myListingsKey(status, page),
    queryFn: () => fetchMyListings(status, page),
  });

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('pages.myListings')}</h1>
        <ButtonLink to="/sell">{t('listings.mine.new')}</ButtonLink>
      </div>
      <Tabs
        label={t('listings.mine.tabs')}
        tabs={LISTING_STATUSES.map((value) => ({ id: value, label: t(`statuses.${value}`) }))}
        value={status}
        onChange={(value) => {
          setStatus(value as ListingStatus);
          setPage(1);
        }}
      >
        {error ? (
          <p role="alert" className="py-6 text-center text-danger">
            {errorMessage(t, error)}
          </p>
        ) : !data ? (
          <ListingGridSkeleton />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={PackageOpen}
            title={t(`listings.mine.empty.${status}`)}
            action={
              status === 'AVAILABLE' ? (
                <ButtonLink to="/sell">{t('listings.mine.new')}</ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-6">
            <ListingGrid listings={data.items} />
            <Pagination
              page={data.page}
              pageCount={Math.ceil(data.total / data.pageSize)}
              onPageChange={setPage}
            />
          </div>
        )}
      </Tabs>
    </div>
  );
}
