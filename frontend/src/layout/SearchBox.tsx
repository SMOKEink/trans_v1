import { useId, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search } from 'lucide-react';

// The search field of the navbar: one bordered box (green border + ring while typing) with the
// search icon, the field and a small green "go" button. Submitting goes to /search?q=...
// (the search feature reads the URL). An empty field just opens /search.
export function SearchBox({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const id = useId();
  // On /search the box shows the current query (a shared link /search?q=bike pre-fills it).
  const onSearchPage = useLocation().pathname === '/search';
  const urlQuery = (useSearchParams()[0].get('q') ?? '').slice(0, 100);
  const shown = onSearchPage ? urlQuery : '';
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) {
    // The URL changed (Back, a filter box, a new search): follow it.
    setSeen(shown);
    setText(shown);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const q = text.trim();
    void navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  return (
    <form
      role="search"
      onSubmit={onSubmit}
      className={`relative flex items-center rounded-md border border-muted/80 bg-white transition-colors duration-150 focus-within:border-green-700 focus-within:ring-1 focus-within:ring-green-700 hover:border-text ${className}`}
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
      />
      <label className="sr-only" htmlFor={id}>
        {t('layout.searchLabel')}
      </label>
      <input
        id={id}
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={100}
        placeholder={t('layout.searchPlaceholder')}
        className="min-h-10 min-w-0 flex-1 rounded-s-md bg-transparent ps-9 pe-3 text-sm text-text placeholder:text-muted focus-visible:outline-none"
      />
      <button
        type="submit"
        aria-label={t('layout.searchButton')}
        className="m-1 inline-flex size-8 shrink-0 items-center justify-center rounded-[4px] bg-green-700 text-white transition-colors duration-150 hover:bg-green-600"
      >
        {/* rtl:rotate-180 — the arrow points the reading direction (left in Arabic). */}
        <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
      </button>
    </form>
  );
}
