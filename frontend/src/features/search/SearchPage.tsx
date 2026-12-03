import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LISTING_SORTS } from '@jotia/shared';
import { SearchX, SlidersHorizontal } from 'lucide-react';
import {
  Button,
  Dialog,
  EmptyState,
  Field,
  Input,
  Pagination,
  Select,
  Skeleton,
} from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { ListingGrid } from '../listings/ListingGrid';
import { FiltersPanel } from './FiltersPanel';
import { fetchSearch, searchKey } from './search-api';
import { activeFilterCount, readFilters, writeFilters, type SearchFilters } from './search-params';
import { useDebouncedField } from './use-debounced-field';
import { useIsDesktop } from './use-is-desktop';

// /search — guests welcome. The URL is the single source of truth: `filters` is read from it on
// every render and every change writes it back with setSearchParams. So Back/Forward, reload
// and shared links all give the same search, and there is no second copy of the state to keep in sync.
export default function SearchPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.search'));
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const isDesktop = useIsDesktop();
  const [dialogOpen, setDialogOpen] = useState(false);

  // Any change goes back to page 1 (page 4 of the OLD search means nothing for the new one).
  // `replace`: typing rewrites the current history entry, a deliberate choice adds a new one.
  function update(changes: Partial<SearchFilters>, replace = false) {
    setParams(writeFilters({ ...filters, page: 1, ...changes }), { replace });
  }
  const clear = () => setParams(new URLSearchParams());

  function goToPage(page: number) {
    setParams(writeFilters({ ...filters, page }));
    window.scrollTo({ top: 0 });
  }

  const [text, setText] = useDebouncedField(filters.q, (q) => update({ q }, true));

  // `signal` is given by TanStack Query: when the filters change, the previous request is aborted.
  // keepPreviousData: the old results stay on screen (dimmed) until the new ones arrive.
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: searchKey(filters),
    queryFn: ({ signal }) => fetchSearch(filters, signal),
    placeholderData: keepPreviousData,
  });

  const filterCount = activeFilterCount(filters);
  const anything = filterCount > 0 || filters.q !== '';

  const panel = <FiltersPanel filters={filters} update={update} clear={clear} />;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('pages.search')}</h1>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Field label={t('search.searchLabel')}>
            {(control) => (
              <Input
                {...control}
                type="search"
                maxLength={100}
                value={text}
                placeholder={t('search.searchPlaceholder')}
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="min-w-44">
          <Field label={t('search.sort')}>
            {(control) => (
              <Select
                {...control}
                value={filters.sort}
                onChange={(event) => update({ sort: event.target.value as SearchFilters['sort'] })}
              >
                {LISTING_SORTS.map((sort) => (
                  <option key={sort} value={sort}>
                    {t(`search.sorts.${sort}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {!isDesktop && (
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            <SlidersHorizontal aria-hidden="true" className="size-5" />
            {filterCount > 0
              ? t('search.filtersCount', { count: filterCount })
              : t('search.filters')}
          </Button>
        )}
      </div>

      <div className="flex gap-6">
        {isDesktop && (
          <aside
            aria-label={t('search.filtersTitle')}
            className="sticky top-24 w-64 shrink-0 self-start rounded-md border border-line bg-white p-5"
          >
            {panel}
          </aside>
        )}

        <section aria-label={t('search.resultsLabel')} className="min-w-0 flex-1">
          {/* Announced by screen readers each time the count changes. */}
          <p aria-live="polite" className="mb-3 text-sm text-text">
            {data
              ? data.total === 0
                ? t('search.noResults')
                : t('search.results', { count: data.total })
              : ''}
          </p>

          {error && !data ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-danger">{errorMessage(t, error)}</p>
              <Button variant="secondary" onClick={() => void refetch()}>
                {t('common.retry')}
              </Button>
            </div>
          ) : !data ? (
            <ul
              aria-label={t('common.loading')}
              className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3"
            >
              {Array.from({ length: 6 }, (_, index) => (
                <li key={index}>
                  <Skeleton className="aspect-square w-full" />
                </li>
              ))}
            </ul>
          ) : data.items.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t('search.emptyTitle')}
              text={t('search.emptyText')}
              action={anything ? <Button onClick={clear}>{t('search.clear')}</Button> : undefined}
            />
          ) : (
            <div aria-busy={isPlaceholderData} className={isPlaceholderData ? 'opacity-60' : ''}>
              <ListingGrid listings={data.items} />
              <div className="mt-6">
                <Pagination
                  page={data.page}
                  pageCount={Math.ceil(data.total / data.pageSize)}
                  onPageChange={goToPage}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      <Dialog
        open={!isDesktop && dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('search.filtersTitle')}
      >
        <div className="mt-4 flex flex-col gap-4">
          {panel}
          <Button onClick={() => setDialogOpen(false)}>{t('search.showResults')}</Button>
        </div>
      </Dialog>
    </div>
  );
}
