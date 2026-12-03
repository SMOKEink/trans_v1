import type { ElementType } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Armchair,
  Baby,
  BookOpen,
  Car,
  Compass,
  Dumbbell,
  Ellipsis,
  Gamepad2,
  Gem,
  Hammer,
  Laptop,
  Refrigerator,
  Shirt,
  Smartphone,
  Tv,
} from 'lucide-react';
import { CATEGORY_KEYS, type CategoryKey } from '@jotia/shared';

// One icon per category key (the names are translated in `categories.<key>`).
const ICONS: Record<CategoryKey, ElementType> = {
  phones: Smartphone,
  computers: Laptop,
  electronics: Tv,
  gaming: Gamepad2,
  appliances: Refrigerator,
  furniture: Armchair,
  clothing: Shirt,
  kids: Baby,
  sports: Dumbbell,
  books: BookOpen,
  vehicles: Car,
  tools: Hammer,
  collectibles: Gem,
  other: Ellipsis,
};

// The category strip under the hero (design 06 §5): "All" then the 14 categories in one row that
// scrolls sideways when it does not fit. Each item is a plain LINK to /?category=… (Back/Forward
// and shared links work; the current one is green and has aria-current="page"). The other
// filters of the URL (city, condition) are kept.
export function CategoryStrip({ selected, params }: { selected: string; params: URLSearchParams }) {
  const { t } = useTranslation();
  const href = (category: string) => {
    const next = new URLSearchParams(params);
    if (category) next.set('category', category);
    else next.delete('category');
    const query = next.toString();
    return query ? `/?${query}` : '/';
  };
  const items = [
    { key: '', icon: Compass, label: t('home.allCategories') },
    ...CATEGORY_KEYS.map((key) => ({ key, icon: ICONS[key], label: t(`categories.${key}`) })),
  ];
  return (
    <nav aria-label={t('home.categoriesTitle')} className="border-b border-line bg-white">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-3 [scrollbar-width:thin]">
        {items.map(({ key, icon: Icon, label }) => {
          const current = key === selected;
          return (
            <li key={key || 'all'} className="shrink-0">
              <Link
                to={href(key)}
                preventScrollReset
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-9 items-center gap-2 rounded-md px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                  current
                    ? 'bg-green-700 text-white'
                    : 'text-muted hover:bg-green-50 hover:text-ink'
                }`}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
