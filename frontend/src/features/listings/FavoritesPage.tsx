import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Heart } from 'lucide-react';
import { ButtonLink, EmptyState, Pagination, ListingGridSkeleton } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { ListingGrid } from './ListingGrid';
import { RequireLogin } from './RequireLogin';
import { fetchMyFavorites, myFavoritesKey } from './listings-api';

// /me/favorites — listings I saved (only the ones still visible to the public).
export default function FavoritesPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.favorites'));
  return <RequireLogin>{() => <Favorites />}</RequireLogin>;
}

function Favorites() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, error } = useQuery({
    queryKey: myFavoritesKey(page),
    queryFn: () => fetchMyFavorites(page),
  });
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <h1 className="text-3xl font-bold">{t('pages.favorites')}</h1>
      {error ? (
        <p role="alert" className="py-6 text-center text-danger">
          {errorMessage(t, error)}
        </p>
      ) : !data ? (
        <ListingGridSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title={t('listings.favorites.emptyTitle')}
          text={t('listings.favorites.emptyText')}
          action={<ButtonLink to="/">{t('listings.favorites.browse')}</ButtonLink>}
        />
      ) : (
        <>
          <ListingGrid listings={data.items} />
          <Pagination
            page={data.page}
            pageCount={Math.ceil(data.total / data.pageSize)}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
