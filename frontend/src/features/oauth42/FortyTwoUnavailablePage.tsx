import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { buttonClasses } from '../../components/ui';
import { usePageTitle } from '../../lib/use-page-title';

// Where the backend's "503 42 login unavailable" page sends the browser (translated here).
export default function FortyTwoUnavailablePage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.login42Unavailable'));

  return (
    <section className="mx-auto max-w-md text-center">
      <h1 className="text-3xl font-bold">{t('oauth42.unavailable.title')}</h1>
      <p className="mt-3 text-text">{t('oauth42.unavailable.body')}</p>
      <div className="mt-6 flex flex-col items-center gap-3">
        <a href="/api/auth/42" className={buttonClasses('primary', 'md')}>
          {t('oauth42.unavailable.retry')}
        </a>
        <Link to="/login" className="font-medium text-green-700 underline">
          {t('oauth42.unavailable.back')}
        </Link>
      </div>
    </section>
  );
}
