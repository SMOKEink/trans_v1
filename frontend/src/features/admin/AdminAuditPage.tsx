import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PAGE_SIZE_DEFAULT } from '@jotia/shared';
import { Alert, EmptyState, Pagination, Select } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { auditKey, fetchAudit, type AuditFilters } from './admin-api';
import { AuditEntryRow } from './AuditEntryRow';
import { StaffGuard } from './StaffGuard';

// The actions staff can do today (a code stored in the log; translated by admin.audit.actions.*).
const AUDIT_ACTIONS = [
  'USER_BANNED',
  'USER_UNBANNED',
  'USER_EDITED',
  'USER_DELETED',
  'ROLE_CHANGED',
  'LISTING_REMOVED',
  'TWO_FACTOR_RESET',
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// /admin/audit — admins and above. Newest first.
export default function AdminAuditPage() {
  return (
    <StaffGuard minimum="ADMIN">
      <AuditContent />
    </StaffGuard>
  );
}

function readFilters(params: URLSearchParams): AuditFilters {
  const page = Number(params.get('page'));
  const id = (name: string) => {
    const value = params.get(name) ?? '';
    return UUID.test(value) ? value : '';
  };
  const action = params.get('action') ?? '';
  return {
    action: (AUDIT_ACTIONS as readonly string[]).includes(action) ? action : '',
    actorId: id('actorId'),
    targetUserId: id('targetUserId'),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function AuditContent() {
  const { t } = useTranslation();
  usePageTitle(t('pages.adminAudit'));
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);

  function update(changes: Partial<AuditFilters>) {
    const next = { ...filters, page: 1, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value !== '' && !(key === 'page' && value === 1)) search.set(key, String(value));
    }
    setParams(search);
  }

  const audit = useQuery({
    queryKey: auditKey(filters),
    queryFn: ({ signal }) => fetchAudit(filters, signal),
    placeholderData: keepPreviousData,
  });
  const pageCount = audit.data ? Math.max(1, Math.ceil(audit.data.total / PAGE_SIZE_DEFAULT)) : 1;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('pages.adminAudit')}</h1>
        <Link to="/admin/users" className="font-medium text-green-700 underline">
          {t('admin.audit.usersLink')}
        </Link>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-col gap-1.5">
          <label htmlFor="audit-action" className="text-sm font-medium">
            {t('admin.audit.action')}
          </label>
          <Select
            id="audit-action"
            value={filters.action}
            onChange={(event) => update({ action: event.target.value })}
          >
            <option value="">{t('admin.audit.anyAction')}</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {t(`admin.audit.actions.${action}`)}
              </option>
            ))}
          </Select>
        </div>
        {filters.actorId || filters.targetUserId ? (
          <button
            type="button"
            onClick={() => update({ actorId: '', targetUserId: '' })}
            className="min-h-11 rounded-md px-3 font-medium text-green-700 underline"
          >
            {t('admin.audit.clearPeople')}
          </button>
        ) : null}
      </div>

      {audit.isError ? <Alert role="alert">{errorMessage(t, audit.error)}</Alert> : null}
      {audit.data && audit.data.items.length === 0 ? (
        <EmptyState title={t('admin.audit.empty')} headingLevel="h2" />
      ) : null}
      {audit.data ? (
        <>
          <ul className={`flex flex-col gap-2 ${audit.isPlaceholderData ? 'opacity-60' : ''}`}>
            {audit.data.items.map((entry) => (
              <AuditEntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
          <Pagination
            page={filters.page}
            pageCount={pageCount}
            onPageChange={(page) => update({ page })}
          />
        </>
      ) : null}
    </div>
  );
}
