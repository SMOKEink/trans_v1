import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PAGE_SIZE_DEFAULT, ROLES, USER_STATUSES } from '@jotia/shared';
import { Alert, Badge, Card, EmptyState, Input, Pagination, Select } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { useDebouncedField } from '../search/use-debounced-field';
import { fetchUsers, usersKey, type UsersFilters } from './admin-api';
import { RoleBadge, StatusBadges } from './badges';
import { StaffGuard } from './StaffGuard';
import { formatDay } from '../../lib/format';

// /admin/users: moderators and above. Search by username prefix, filter by role / status.
export default function AdminUsersPage() {
  return (
    <StaffGuard minimum="MODERATOR">
      <UsersContent />
    </StaffGuard>
  );
}

function readFilters(params: URLSearchParams): UsersFilters {
  const role = params.get('role') ?? '';
  const status = params.get('status') ?? '';
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') ?? '').slice(0, 50),
    role: (ROLES as readonly string[]).includes(role) ? role : '',
    status: (USER_STATUSES as readonly string[]).includes(status) ? status : '',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function UsersContent() {
  const { t, i18n } = useTranslation();
  usePageTitle(t('pages.adminUsers'));
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);

  function update(changes: Partial<UsersFilters>) {
    const next = { ...filters, page: 1, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value !== '' && !(key === 'page' && value === 1)) search.set(key, String(value));
    }
    setParams(search);
  }

  const [text, setText] = useDebouncedField(filters.q, (q) => update({ q }));
  const users = useQuery({
    queryKey: usersKey(filters),
    queryFn: ({ signal }) => fetchUsers(filters, signal),
    placeholderData: keepPreviousData,
  });
  const pageCount = users.data ? Math.max(1, Math.ceil(users.data.total / PAGE_SIZE_DEFAULT)) : 1;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('pages.adminUsers')}</h1>
        <Link to="/admin/audit" className="font-medium text-green-700 underline">
          {t('admin.users.auditLink')}
        </Link>
      </header>

      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="grid gap-3 sm:grid-cols-3"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admin-q" className="text-sm font-medium">
            {t('admin.users.search')}
          </label>
          <Input
            id="admin-q"
            type="search"
            value={text}
            maxLength={50}
            autoComplete="off"
            placeholder={t('admin.users.searchPlaceholder')}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admin-role" className="text-sm font-medium">
            {t('admin.users.role')}
          </label>
          <Select
            id="admin-role"
            value={filters.role}
            onChange={(event) => update({ role: event.target.value })}
          >
            <option value="">{t('admin.users.anyRole')}</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`admin.roles.${role}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admin-status" className="text-sm font-medium">
            {t('admin.users.status')}
          </label>
          <Select
            id="admin-status"
            value={filters.status}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">{t('admin.users.anyStatus')}</option>
            {USER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.status.${status}`)}
              </option>
            ))}
          </Select>
        </div>
      </form>

      {users.isError ? <Alert role="alert">{errorMessage(t, users.error)}</Alert> : null}
      {users.data && users.data.items.length === 0 ? (
        <EmptyState title={t('admin.users.empty')} headingLevel="h2" />
      ) : null}
      {users.data ? (
        <>
          <p className="text-sm text-muted" role="status">
            {t('admin.users.count', { count: users.data.total })}
          </p>
          <ul className={`flex flex-col gap-2 ${users.isPlaceholderData ? 'opacity-60' : ''}`}>
            {users.data.items.map((user) => (
              <li key={user.id}>
                <Card className="!p-3">
                  <Link
                    to={`/admin/users/${user.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md"
                  >
                    <span className="min-w-0">
                      <span className="block break-all font-medium text-ink">{user.username}</span>
                      {user.email ? (
                        <span dir="ltr" className="block break-all text-sm text-muted">
                          {user.email}
                        </span>
                      ) : null}
                      <span className="block text-sm text-muted">
                        {t('admin.users.created', {
                          date: formatDay(user.createdAt, i18n.language),
                        })}
                        {' · '}
                        {t('admin.users.listings', { count: user.listingsCount })}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <RoleBadge role={user.role} />
                      <StatusBadges bannedAt={user.bannedAt} deletedAt={user.deletedAt} />
                    </span>
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination
            page={filters.page}
            pageCount={pageCount}
            onPageChange={(page) => update({ page })}
          />
        </>
      ) : null}
      {users.isPending ? <Badge>{t('common.loading')}</Badge> : null}
    </div>
  );
}
