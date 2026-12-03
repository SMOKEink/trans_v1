import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { ButtonLink, EmptyState } from '../components/ui';
import { usePageTitle } from '../lib/use-page-title';

// 404: the empty state, with its own zellige photo (a different one from the empty lists).
export function NotFoundPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.notFound'));
  return (
    <div className="mx-auto max-w-3xl py-8">
      <p aria-hidden="true" className="mb-4 text-hero font-bold text-line">
        404
      </p>
      <EmptyState
        icon={SearchX}
        headingLevel="h1"
        photo="detail"
        title={t('pages.notFound')}
        text={t('notFound.text')}
        action={<ButtonLink to="/">{t('common.backHome')}</ButtonLink>}
      />
    </div>
  );
}
