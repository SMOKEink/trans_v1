import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ROLES, type Role } from '@jotia/shared';
import { PageSkeleton } from '../../components/ui';
import { EmptyState } from '../../components/ui';
import { useCurrentUser } from '../../lib/current-user';

// Comfort guard for the staff pages: guests go to the login page, users whose role is too low see a
// 403 page. The SERVER still checks every call (requireRole + the rank rule).
export function StaffGuard({ minimum, children }: { minimum: Role; children: ReactNode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data: user } = useCurrentUser();

  if (user === null) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!user) {
    return <PageSkeleton />;
  }
  if (ROLES.indexOf(user.role) < ROLES.indexOf(minimum)) {
    return (
      <EmptyState
        headingLevel="h1"
        title={t('admin.forbidden.title')}
        text={t('admin.forbidden.text')}
      />
    );
  }
  return <>{children}</>;
}
