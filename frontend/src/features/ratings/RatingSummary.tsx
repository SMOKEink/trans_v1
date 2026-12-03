import { useTranslation } from 'react-i18next';
import type { PublicProfileDto } from '@jotia/shared';
import { StarRating } from '../../components/ui';
import { formatDecimal, formatNumber } from '../../lib/format';

// "★★★★☆ 4.3 / 5 (12 ratings)": plural forms per language (ratings.summary_*), numbers via Intl.
export function RatingSummary({ rating }: { rating: PublicProfileDto['rating'] }) {
  const { t, i18n } = useTranslation();
  if (rating.average === null) {
    return <p className="text-sm text-muted">{t('profile.noRatings')}</p>;
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-text">
      <StarRating value={rating.average} />
      <span>
        {t('ratings.summary', {
          count: rating.count,
          average: formatDecimal(rating.average, i18n.language),
          total: formatNumber(rating.count, i18n.language),
        })}
      </span>
    </p>
  );
}
