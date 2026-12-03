import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { pageWindow } from './page-window';

// Page numbers with "previous / next". The arrows are drawn for left-to-right and rotated
// 180° in Arabic with the `rtl:` variant, so "next" always points the reading direction.
interface PaginationProps {
  page: number; // current page, starts at 1
  pageCount: number;
  onPageChange: (page: number) => void;
}

const item =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-base font-medium';

export function Pagination({ page, pageCount, onPageChange }: PaginationProps) {
  const { t } = useTranslation();
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={t('ui.pagination.label')}>
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label={t('ui.pagination.previous')}
            className={`${item} text-ink hover:bg-surface disabled:opacity-40`}
          >
            <ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
          </button>
        </li>
        {pageWindow(page, pageCount).map((entry, index) => (
          <li key={entry === 'gap' ? `gap-${index}` : entry}>
            {entry === 'gap' ? (
              <span aria-hidden="true" className="px-1 text-muted">
                …
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onPageChange(entry)}
                aria-label={t('ui.pagination.page', { page: entry })}
                aria-current={entry === page ? 'page' : undefined}
                className={`${item} ${
                  entry === page ? 'bg-green-700 text-white' : 'text-ink hover:bg-surface'
                }`}
              >
                {entry}
              </button>
            )}
          </li>
        ))}
        <li>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
            aria-label={t('ui.pagination.next')}
            className={`${item} text-ink hover:bg-surface disabled:opacity-40`}
          >
            <ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
