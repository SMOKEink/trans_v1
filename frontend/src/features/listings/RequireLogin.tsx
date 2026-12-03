import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CurrentUserDto } from '@jotia/shared';
import { useCurrentUser } from '../../lib/current-user';

// Comfort guard for pages that need a login: guests are sent to /login?next=<this page>.
// (The server refuses every call from a guest anyway.)
export function RequireLogin({ children }: { children: (user: CurrentUserDto) => ReactNode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data: user } = useCurrentUser();
  if (user === null) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (!user) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;
  return <>{children(user)}</>;
}
