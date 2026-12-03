import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '../../lib/current-user';
import { usePageTitle } from '../../lib/use-page-title';
import { ChangeEmailForm } from './ChangeEmailForm';
import { ChangePasswordForm } from './ChangePasswordForm';
import { TwoFactorSection } from '../two-factor/TwoFactorSection';
import { SessionsList } from './SessionsList';

// Settings → Security. (2FA lives in features/two-factor.)
export default function SecurityPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.settingsSecurity'));
  const location = useLocation();
  const { data: user } = useCurrentUser();

  // Comfort redirect only: the server refuses every one of these calls to a guest anyway.
  if (user === null) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!user) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <h1 className="text-3xl font-bold">{t('pages.settingsSecurity')}</h1>
      <SessionsList />
      <TwoFactorSection />
      {user.authProvider === 'EMAIL' ? (
        <>
          <ChangePasswordForm />
          <ChangeEmailForm currentEmail={user.email} />
        </>
      ) : (
        <p className="rounded-md bg-surface px-3 py-2 text-text">{t('auth.fortyTwoNotice')}</p>
      )}
    </div>
  );
}
