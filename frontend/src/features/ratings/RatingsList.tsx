import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react';
import { Avatar, EmptyState, Pagination, StarRating, RowsSkeleton } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { formatDate, isolate } from '../../lib/format';
import { fetchProfileRatings, profileRatingsKey } from './ratings-api';

// The ratings a seller received, newest first, 20 per page. Public: guests see it too.
export function RatingsList({ username }: { username: string }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, error } = useQuery({
    queryKey: profileRatingsKey(username, page),
    queryFn: () => fetchProfileRatings(username, page),
    placeholderData: (previous) => previous,
  });

  return (
    <section aria-labelledby="ratings-title" className="flex flex-col gap-3">
      <h2 id="ratings-title" className="text-xl font-semibold">
        {t('ratings.title')}
      </h2>
      {error ? (
        <p role="alert" className="text-danger">
          {errorMessage(t, error)}
        </p>
      ) : !data ? (
        <RowsSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={Star}
          headingLevel="h3"
          title={t('ratings.emptyTitle')}
          text={t('ratings.emptyText')}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {data.items.map((rating) => {
              const raterName = rating.rater.deleted
                ? t('notifications.deletedUser')
                : rating.rater.username;
              const about = t('ratings.about', {
                title: isolate(rating.listing.title, i18n.language),
              });
              return (
                <li
                  key={rating.id}
                  className="flex flex-col gap-2 rounded-md border border-line bg-white p-4"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StarRating value={rating.stars} />
                    <span className="flex items-center gap-2 text-sm text-text">
                      <Avatar src={rating.rater.avatarUrl} name={raterName} size="sm" />
                      {rating.rater.deleted ? (
                        raterName
                      ) : (
                        <Link to={`/u/${raterName}`} className="font-medium underline">
                          {raterName}
                        </Link>
                      )}
                    </span>
                    <span className="text-sm text-muted">
                      {formatDate(rating.createdAt, i18n.language)}
                    </span>
                  </div>
                  {rating.comment && (
                    <p dir="auto" className="whitespace-pre-line break-words text-text">
                      {rating.comment}
                    </p>
                  )}
                  <p className="text-sm text-muted">
                    {rating.listing.visible ? (
                      <Link to={`/listings/${rating.listing.id}`} className="underline">
                        {about}
                      </Link>
                    ) : (
                      about
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            pageCount={Math.max(1, Math.ceil(data.total / data.pageSize))}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
