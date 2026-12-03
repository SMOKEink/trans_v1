import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Avatar, Button, Card, EmptyState } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { fetchUser, unbanRequest, userKey } from './admin-api';
import { AuditEntryRow } from './AuditEntryRow';
import { RoleBadge, StatusBadges } from './badges';
import { StaffGuard } from './StaffGuard';
import { BanDialog, DeleteDialog, EditDialog, RoleDialog } from './UserDialogs';
import { useStaffAction } from './use-staff-action';
import { resetTwoFactor } from '../two-factor/api';
import { formatDay } from '../../lib/format';

// /admin/users/:id — one user, as staff see them. Only the actions the server's `flags` allow are
// shown (rank rule); the server checks them again on every call.
export default function AdminUserPage() {
  return (
    <StaffGuard minimum="MODERATOR">
      <UserContent />
    </StaffGuard>
  );
}

type Dialogs = 'ban' | 'edit' | 'role' | 'delete' | null;

function UserContent() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const query = useQuery({ queryKey: userKey(id), queryFn: () => fetchUser(id), retry: false });
  const unban = useStaffAction(() => unbanRequest(id), 'admin.unban.done');
  // Reset 2FA (F12 endpoint): same rank rule as editing the profile (ADMIN+, on someone below).
  const resetTfa = useStaffAction(() => resetTwoFactor(id), 'admin.user.resetTwoFactorDone');
  usePageTitle(query.data?.username ?? t('pages.adminUser'));

  if (query.isPending) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <EmptyState
        headingLevel="h1"
        title={notFound ? t('admin.user.notFound') : errorMessage(t, query.error)}
        action={
          <Link to="/admin/users" className="font-medium text-green-700 underline">
            {t('admin.user.back')}
          </Link>
        }
      />
    );
  }

  const user = query.data;
  const { flags } = user;
  const any =
    flags.canEdit || flags.canBan || flags.canUnban || flags.canChangeRole || flags.canDelete;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link to="/admin/users" className="w-fit text-sm font-medium text-green-700 underline">
        {t('admin.user.back')}
      </Link>

      <header className="flex flex-wrap items-center gap-4">
        <Avatar src={user.avatarUrl} name={user.username} size="lg" />
        <div className="min-w-0">
          <h1 className="break-all text-2xl font-semibold">{user.username}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-1.5">
            <RoleBadge role={user.role} />
            <StatusBadges bannedAt={user.bannedAt} deletedAt={user.deletedAt} />
          </p>
        </div>
      </header>

      {user.bannedAt && !user.deletedAt ? (
        <Alert role="note">
          <p className="font-semibold">
            {t('admin.user.bannedOn', { date: formatDay(user.bannedAt, i18n.language) })}
          </p>
          <p className="break-words">
            {t('admin.user.banReason')}: <bdi>{user.banReason}</bdi>
          </p>
        </Alert>
      ) : null}

      <Card>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Info label={t('admin.user.email')}>
            {user.email ? (
              <span dir="ltr" className="break-all">
                {user.email}
              </span>
            ) : (
              '—'
            )}
          </Info>
          <Info label={t('admin.user.account')}>
            {t(`admin.user.provider.${user.authProvider}`)}
          </Info>
          <Info label={t('admin.user.created')}>{formatDay(user.createdAt, i18n.language)}</Info>
          <Info label={t('admin.user.twoFactor')}>
            {user.twoFactorEnabled ? t('admin.yes') : t('admin.no')}
          </Info>
          <Info label={t('admin.user.listings')}>
            {(['AVAILABLE', 'RESERVED', 'SOLD', 'REMOVED'] as const)
              .map((status) => `${t(`statuses.${status}`)}: ${user.listingCounts[status]}`)
              .join(' · ')}
          </Info>
          <Info label={t('admin.user.reports')}>{user.reportsAgainst}</Info>
          <Info label={t('admin.user.bio')} wide>
            <span dir="auto" className="break-words">
              {user.bio || '—'}
            </span>
          </Info>
        </dl>
      </Card>

      <section aria-labelledby="actions-title" className="flex flex-col gap-3">
        <h2 id="actions-title" className="text-xl font-semibold">
          {t('admin.user.actions')}
        </h2>
        {any ? (
          <div className="flex flex-wrap gap-2">
            {flags.canBan ? (
              <Button variant="danger" onClick={() => setDialog('ban')}>
                {t('admin.user.ban')}
              </Button>
            ) : null}
            {flags.canUnban ? (
              <Button variant="secondary" loading={unban.isPending} onClick={() => unban.mutate()}>
                {t('admin.user.unban')}
              </Button>
            ) : null}
            {flags.canEdit ? (
              <Button variant="secondary" onClick={() => setDialog('edit')}>
                {t('admin.user.edit')}
              </Button>
            ) : null}
            {flags.canEdit && user.twoFactorEnabled ? (
              <Button
                variant="secondary"
                loading={resetTfa.isPending}
                onClick={() => resetTfa.mutate(undefined)}
              >
                {t('admin.user.resetTwoFactor')}
              </Button>
            ) : null}
            {flags.canChangeRole ? (
              <Button variant="secondary" onClick={() => setDialog('role')}>
                {t('admin.user.changeRole')}
              </Button>
            ) : null}
            {flags.canDelete ? (
              <Button variant="danger" onClick={() => setDialog('delete')}>
                {t('admin.user.delete')}
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="rounded-md bg-surface px-3 py-2 text-text">{t('admin.user.noActions')}</p>
        )}
      </section>

      <section aria-labelledby="history-title" className="flex flex-col gap-3">
        <h2 id="history-title" className="text-xl font-semibold">
          {t('admin.user.history')}
        </h2>
        {user.recentAudit.length === 0 ? (
          <p className="text-muted">{t('admin.user.noHistory')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {user.recentAudit.map((entry) => (
              <AuditEntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </section>

      <BanDialog user={user} open={dialog === 'ban'} onClose={() => setDialog(null)} />
      <EditDialog user={user} open={dialog === 'edit'} onClose={() => setDialog(null)} />
      <RoleDialog user={user} open={dialog === 'role'} onClose={() => setDialog(null)} />
      <DeleteDialog user={user} open={dialog === 'delete'} onClose={() => setDialog(null)} />
    </div>
  );
}

function Info({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}
