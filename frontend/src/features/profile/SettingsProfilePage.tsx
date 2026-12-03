import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui';
import { useCurrentUser } from '../../lib/current-user';
import { usePageTitle } from '../../lib/use-page-title';
import { DeleteAccountSection } from '../account/DeleteAccountSection';
import { AvatarEditor } from './AvatarEditor';
import { ProfileForm } from './ProfileForm';

// Settings → Profile: photo, username, bio.
export default function SettingsProfilePage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.settingsProfile'));
  const location = useLocation();
  const { data: user } = useCurrentUser();

  // Comfort redirect only: the server refuses every one of these calls to a guest anyway.
  if (user === null) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!user) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('pages.settingsProfile')}</h1>
        <ButtonLink to={`/u/${user.username}`} variant="secondary" size="sm">
          {t('profile.viewPublic')}
        </ButtonLink>
      </div>
      <AvatarEditor user={user} />
      {/* key: the form restarts if the username changes elsewhere (e.g. another tab) */}
      <ProfileForm key={user.username} user={user} />
      <DeleteAccountSection user={user} />
    </div>
  );
}
