import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { PAGE_SIZE_DEFAULT, REPORT_STATUSES, type ReportStatus } from '@jotia/shared';
import { Alert, EmptyState, Pagination, Select, Tabs } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { StaffGuard } from '../admin/StaffGuard';
import { fetchReports, reportsKey, type ReportFilters } from './moderation-api';
import { ReportCard } from './ReportCard';

// /mod/reports: the moderation queue (moderators and above). Tabs Open / Resolved / Dismissed,
// a listing / user filter and pagination; the filters live in the URL.
export default function ModerationPage() {
  return (
    <StaffGuard minimum="MODERATOR">
      <QueueContent />
    </StaffGuard>
  );
}

function readFilters(params: URLSearchParams): ReportFilters {
  const status = params.get('status') ?? '';
  const targetType = params.get('targetType') ?? '';
  const page = Number(params.get('page'));
  return {
    status: (REPORT_STATUSES as readonly string[]).includes(status)
      ? (status as ReportStatus)
      : 'OPEN',
    targetType: targetType === 'listing' || targetType === 'user' ? targetType : '',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function QueueContent() {
  const { t } = useTranslation();
  usePageTitle(t('pages.modReports'));
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);

  function update(changes: Partial<ReportFilters>) {
    const next = { ...filters, page: 1, ...changes };
    const search = new URLSearchParams();
    if (next.status !== 'OPEN') search.set('status', next.status);
    if (next.targetType) search.set('targetType', next.targetType);
    if (next.page > 1) search.set('page', String(next.page));
    setParams(search);
  }

  const reports = useQuery({
    queryKey: reportsKey(filters),
    queryFn: ({ signal }) => fetchReports(filters, signal),
    placeholderData: keepPreviousData,
  });
  const pageCount = reports.data
    ? Math.max(1, Math.ceil(reports.data.total / PAGE_SIZE_DEFAULT))
    : 1;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('pages.modReports')}</h1>
        <p className="mt-1 text-text">{t('moderation.intro')}</p>
      </header>

      <Tabs
        label={t('moderation.tabsLabel')}
        tabs={REPORT_STATUSES.map((status) => ({
          id: status,
          label: t(`moderation.tabs.${status}`),
        }))}
        value={filters.status}
        onChange={(status) => update({ status: status as ReportStatus })}
      >
        <div className="flex flex-col gap-4">
          <div className="flex max-w-xs flex-col gap-1.5">
            <label htmlFor="mod-target" className="text-sm font-medium">
              {t('moderation.filter.label')}
            </label>
            <Select
              id="mod-target"
              value={filters.targetType}
              onChange={(event) =>
                update({ targetType: event.target.value as ReportFilters['targetType'] })
              }
            >
              <option value="">{t('moderation.filter.all')}</option>
              <option value="listing">{t('moderation.filter.listing')}</option>
              <option value="user">{t('moderation.filter.user')}</option>
            </Select>
          </div>

          {reports.isError ? <Alert role="alert">{errorMessage(t, reports.error)}</Alert> : null}
          {reports.isPending ? (
            <p className="py-6 text-center text-muted">{t('common.loading')}</p>
          ) : null}
          {reports.data && reports.data.items.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={t(`moderation.empty.${filters.status}`)}
              headingLevel="h2"
            />
          ) : null}
          {reports.data && reports.data.items.length > 0 ? (
            <>
              <p className="text-sm text-muted" role="status">
                {t('moderation.count', { count: reports.data.total })}
              </p>
              <ul
                className={`flex flex-col gap-3 ${reports.isPlaceholderData ? 'opacity-60' : ''}`}
              >
                {reports.data.items.map((report) => (
                  <li key={report.id}>
                    <ReportCard report={report} />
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
        </div>
      </Tabs>
    </div>
  );
}
