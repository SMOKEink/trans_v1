import { useTranslation } from 'react-i18next';
import { formatPrice } from '../../lib/format';

// The price in ink, bold, with tabular digits (design 06 §3: red is kept for "Sell an item").
// "Negotiable" is a small green word next to it. `size="lg"` is the big price of the listing page.
export function PriceTag({
  amount,
  negotiable = false,
  size = 'md',
}: {
  amount: number;
  negotiable?: boolean;
  size?: 'md' | 'lg';
}) {
  const { t, i18n } = useTranslation();
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span
        className={`font-bold whitespace-nowrap tabular-nums ${size === 'lg' ? 'text-3xl text-green-700' : 'text-lg text-ink'}`}
      >
        {formatPrice(amount, i18n.language)}
      </span>
      {negotiable && (
        <span className="text-xs font-semibold text-green-700">{t('ui.negotiable')}</span>
      )}
    </span>
  );
}
