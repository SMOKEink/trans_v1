import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Logo } from '../components/Logo';

// Light footer (design 06 §3): the faint green "surface" tint with a thin top border, the
// wordmark + tagline, the main links, the two legal pages (mandatory), the status page and the
// language switcher.
export function Footer() {
  const { t } = useTranslation();
  const link =
    'rounded-md text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline';
  const links = [
    { to: '/', label: t('home.explore') },
    { to: '/sell', label: t('layout.sellItem') },
    { to: '/me/favorites', label: t('layout.favorites') },
    { to: '/messages', label: t('layout.messages') },
    { to: '/privacy', label: t('pages.privacy') },
    { to: '/terms', label: t('pages.terms') },
    { to: '/status', label: t('pages.status') },
  ];
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <Logo />
          <p className="max-w-sm text-muted">{t('app.tagline')}</p>
        </div>
        <nav aria-label={t('layout.footerNav')}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {links.map(({ to, label }) => (
              <li key={to}>
                <Link to={to} className={link}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <LanguageSwitcher />
      </div>
      <p className="border-t border-line px-4 py-4 text-center text-xs text-muted">
        {t('layout.rights', { year: new Date().getFullYear() })}
      </p>
    </footer>
  );
}
