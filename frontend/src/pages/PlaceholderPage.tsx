import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../lib/use-page-title';

// Stub for a route whose feature is not built yet. Each feature replaces its stub in router.tsx.
export function PlaceholderPage({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  const title = t(titleKey);
  usePageTitle(title);
  return (
    <section>
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="mt-2 text-muted">{t('common.comingSoon')}</p>
    </section>
  );
}
