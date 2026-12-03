import { CATEGORY_KEYS, LISTING_CONDITIONS, listListingsQuerySchema } from '@jotia/shared';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select } from '../../components/ui';
import { fieldErrorMessage } from '../../lib/errors';
import { sortedCities } from '../../lib/format';
import { activeFilterCount, type SearchFilters } from './search-params';
import { useDebouncedField } from './use-debounced-field';

// Checks the two price boxes with the SAME schema the server uses (shared/). Returns the error
// CODE of each box ("INVALID_FORMAT", "TOO_BIG:10000000", "PRICE_RANGE"…), translated below.
function priceErrors(minPrice: string, maxPrice: string) {
  const result = listListingsQuerySchema.safeParse({
    ...(minPrice ? { minPrice } : {}),
    ...(maxPrice ? { maxPrice } : {}),
  });
  const errors: { minPrice?: string; maxPrice?: string } = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (field === 'minPrice' || field === 'maxPrice') errors[field] ??= issue.message;
    }
  }
  return errors;
}

interface FiltersPanelProps {
  filters: SearchFilters;
  // `replace` = true while typing (does not fill the Back button with every keystroke).
  update: (changes: Partial<SearchFilters>, replace?: boolean) => void;
  clear: () => void;
}

// Category, city, condition and price range. Each discrete choice is a new history entry
// (Back undoes it); the two price boxes wait 300 ms like the text box.
export function FiltersPanel({ filters, update, clear }: FiltersPanelProps) {
  const { t, i18n } = useTranslation();
  const [minText, setMinText] = useDebouncedField(
    filters.minPrice,
    (minPrice) => update({ minPrice }, true),
    (value) => !hasPriceError(value, filters.maxPrice),
  );
  const [maxText, setMaxText] = useDebouncedField(
    filters.maxPrice,
    (maxPrice) => update({ maxPrice }, true),
    (value) => !hasPriceError(filters.minPrice, value),
  );
  const errors = priceErrors(minText.trim(), maxText.trim());
  const invalid = errors.minPrice !== undefined || errors.maxPrice !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <Field label={t('search.category')}>
        {(control) => (
          <Select
            {...control}
            value={filters.category}
            onChange={(event) => update({ category: event.target.value })}
          >
            <option value="">{t('search.all')}</option>
            {CATEGORY_KEYS.map((key) => (
              <option key={key} value={key}>
                {t(`categories.${key}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('search.city')}>
        {(control) => (
          <Select
            {...control}
            value={filters.city}
            onChange={(event) => update({ city: event.target.value })}
          >
            <option value="">{t('search.all')}</option>
            {sortedCities(t, i18n.language).map((city) => (
              <option key={city.key} value={city.key}>
                {city.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('search.condition')}>
        {(control) => (
          <Select
            {...control}
            value={filters.condition}
            onChange={(event) => update({ condition: event.target.value })}
          >
            <option value="">{t('search.all')}</option>
            {LISTING_CONDITIONS.map((key) => (
              <option key={key} value={key}>
                {t(`conditions.${key}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('search.minPrice')} error={fieldErrorMessage(t, errors.minPrice)}>
        {(control) => (
          <Input
            {...control}
            type="number"
            inputMode="numeric"
            min={0}
            value={minText}
            onChange={(event) => setMinText(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('search.maxPrice')} error={fieldErrorMessage(t, errors.maxPrice)}>
        {(control) => (
          <Input
            {...control}
            type="number"
            inputMode="numeric"
            min={0}
            value={maxText}
            onChange={(event) => setMaxText(event.target.value)}
          />
        )}
      </Field>
      {(activeFilterCount(filters) > 0 || invalid) && (
        <Button variant="secondary" onClick={clear}>
          {t('search.clear')}
        </Button>
      )}
    </div>
  );
}

// A price may be written to the URL only if the pair (this box + the other box as the URL has it)
// is valid: the URL never holds a range the server would refuse.
function hasPriceError(minPrice: string, maxPrice: string) {
  const errors = priceErrors(minPrice, maxPrice);
  return errors.minPrice !== undefined || errors.maxPrice !== undefined;
}
