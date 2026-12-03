import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MapPin, SlidersHorizontal } from 'lucide-react';
import { CATEGORY_KEYS, CITY_KEYS, LISTING_CONDITIONS } from '@jotia/shared';
import { ZelligePhoto } from '../components/ZelligePhoto';
import { ButtonLink, Select, buttonClasses } from '../components/ui';
import type { FeedFilters } from '../features/listings/listings-api';
import { usePageTitle } from '../lib/use-page-title';
import { CategoryStrip } from './home/CategoryNav';
import { ListingFeed } from './home/ListingFeed';

const oneOf = (list: readonly string[], value: string | null) =>
  value !== null && list.includes(value) ? value : '';

// Home (design 06-lovable-design §5), from top to bottom:
//  1. hero: a full-width zellige photo under a dark scrim, the headline, "Explore finds" (jumps
//     to the feed) and "Sell an item" (outlined: the navbar keeps the one red button);
//  2. the category strip;
//  3. the listing feed (newest first, loaded page by page while scrolling) with its city and
//     condition filters;
//  4. the "souk promise" band.
// The chosen category, city and condition live in the URL (/?category=phones&city=rabat): Back,
// reload and shared links give the same feed. A bad value in a hand-edited URL is ignored.
export default function HomePage() {
  const { t } = useTranslation();
  usePageTitle(undefined); // the tab shows just "jotia"
  const [params, setParams] = useSearchParams();
  const filters: FeedFilters = {
    category: oneOf(CATEGORY_KEYS, params.get('category')),
    city: oneOf(CITY_KEYS, params.get('city')),
    condition: oneOf(LISTING_CONDITIONS, params.get('condition')),
  };

  const setFilter = (name: 'city' | 'condition', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { preventScrollReset: true });
  };

  // "More filters" opens the full search with the same filters already chosen.
  const chosen = Object.entries(filters).filter(([, value]) => value !== '');
  const searchLink = `/search${chosen.length ? `?${new URLSearchParams(chosen)}` : ''}`;

  const city = filters.city ? t(`cities.${filters.city}`) : '';
  const category = filters.category ? t(`categories.${filters.category}`) : '';
  const title =
    category && city
      ? t('home.categoryIn', { category, city })
      : category || (city ? t('home.feedTitleIn', { city }) : t('home.feedTitle'));

  const chip = (active: boolean) =>
    `inline-flex min-h-8 items-center rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
      active ? 'bg-ink text-white' : 'border border-line bg-white text-ink hover:bg-surface'
    }`;

  const toolbar = (
    <div className="flex flex-col items-start gap-3 sm:items-end">
      <div className="flex items-center gap-2">
        <label className="relative flex items-center">
          <span className="sr-only">{t('search.city')}</span>
          <MapPin
            aria-hidden="true"
            className="pointer-events-none absolute start-3 z-10 size-4 text-green-700"
          />
          <Select
            value={filters.city}
            onChange={(event) => setFilter('city', event.target.value)}
            className="min-h-9 ps-9 text-sm font-medium"
          >
            <option value="">{t('home.allMorocco')}</option>
            {CITY_KEYS.map((key) => (
              <option key={key} value={key}>
                {t(`cities.${key}`)}
              </option>
            ))}
          </Select>
        </label>
        <Link
          to={searchLink}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-medium text-green-700 transition-colors duration-150 hover:border-green-700"
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">{t('home.moreFilters')}</span>
          <span className="sr-only sm:hidden">{t('home.moreFilters')}</span>
        </Link>
      </div>
      <ul aria-label={t('home.conditionFilter')} className="flex flex-wrap gap-1.5">
        <li>
          <button
            type="button"
            aria-pressed={filters.condition === ''}
            onClick={() => setFilter('condition', '')}
            className={chip(filters.condition === '')}
          >
            {t('home.allConditions')}
          </button>
        </li>
        {LISTING_CONDITIONS.map((condition) => (
          <li key={condition}>
            <button
              type="button"
              aria-pressed={filters.condition === condition}
              onClick={() => setFilter('condition', condition)}
              className={chip(filters.condition === condition)}
            >
              {t(`conditions.${condition}`)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="flex flex-col">
      <Hero />
      <CategoryStrip selected={filters.category} params={params} />
      <div className="mx-auto w-full max-w-7xl px-4 py-10">
        <ListingFeed filters={filters} title={title} toolbar={toolbar} />
      </div>
      <PromiseBand />
    </div>
  );
}

// Full-width zellige photo (the only image loaded eagerly, with high priority) under a dark scrim.
// Phones/tablets: a uniform 75 % black layer (the text covers the whole width). From `lg`: a
// sideways gradient, darkest behind the text on the START side (90 % → 75 % at 55 % → 20 %),
// mirrored in Arabic (rtl:bg-linear-to-l); the text column stops before 55 %, so the white text
// keeps AA contrast even over a white tile (scripts/check-contrast.mjs).
// The licence (CC BY-SA 4.0) asks for the author's name next to the photo: the small caption in
// the end corner, on its own dark pill.
function Hero() {
  const { t } = useTranslation();
  return (
    <section className="relative isolate overflow-hidden bg-ink">
      <ZelligePhoto name="hero" priority className="absolute inset-0 -z-20 size-full" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-ink/75 lg:bg-transparent lg:bg-linear-to-r lg:from-ink/90 lg:via-ink/75 lg:via-55% lg:to-ink/20 lg:rtl:bg-linear-to-l"
      />
      <div className="mx-auto max-w-7xl px-4 pt-14 pb-16 sm:pt-16 lg:pt-20 lg:pb-24">
        <div className="max-w-2xl lg:max-w-[52%]">
          <p className="text-xs font-semibold tracking-wide text-white uppercase">
            {t('home.eyebrow')} ·{' '}
            <span lang="ar" className="normal-case">
              {t('app.nameArabic')}
            </span>
          </p>
          <h1 className="mt-3 text-[2.5rem] leading-[1.05] text-white sm:text-6xl lg:text-hero">
            {t('home.heroTitle')}
          </h1>
          <p className="mt-4 max-w-xl text-base text-white sm:text-lg">{t('home.heroText')}</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            {/* A plain anchor: it jumps to the feed further down this page. */}
            <a href="#listings" className={buttonClasses('primary', 'lg')}>
              {t('home.explore')}
            </a>
            <ButtonLink to="/sell" variant="heroOutline" size="lg">
              {t('layout.sellItem')}
            </ButtonLink>
          </div>
        </div>
      </div>
      <p className="absolute end-3 bottom-3 rounded-md bg-ink/80 px-2 py-1 text-[0.6875rem] text-white">
        {t('home.photoCredit')} {t('home.photoPlace')} ·{' '}
        <a
          href="https://commons.wikimedia.org/wiki/File:Jardins_d%27Essais_Botaniques,_Rabat_-_zellij_fountain.jpg"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {/* i18n-ignore: the photographer's user name on Wikimedia Commons */}
          Aemazy
        </a>{' '}
        ·{' '}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {/* i18n-ignore: licence name, the same in every language */}
          CC BY-SA 4.0
        </a>
      </p>
    </section>
  );
}

// "Souk promise": three short reasons on the faint green tint, between two thin borders.
function PromiseBand() {
  const { t } = useTranslation();
  const items = [1, 2, 3].map((n) => ({
    title: t(`home.promise${n}Title`),
    text: t(`home.promise${n}Text`),
  }));
  return (
    <section aria-labelledby="home-promise" className="border-t border-line bg-surface">
      <h2 id="home-promise" className="sr-only">
        {t('home.promiseTitle')}
      </h2>
      <ul className="mx-auto grid max-w-7xl gap-8 px-4 py-12 md:grid-cols-3">
        {items.map(({ title, text }) => (
          <li key={title}>
            <h3 className="text-lg">{title}</h3>
            <p className="mt-1.5 text-sm text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
