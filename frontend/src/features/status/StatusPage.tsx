import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { StatusDto } from '@jotia/shared';
import { Button, Card, RowsSkeleton } from '../../components/ui';
import { formatDateTime, formatFileSize, formatNumber, timeAgo } from '../../lib/format';
import { usePageTitle } from '../../lib/use-page-title';
import { STATUS_KEY, STATUS_REFRESH_MS, fetchStatus } from './status-api';

const TWO_DAYS_MS = 2 * 24 * 3600 * 1000;

// Public page: is the service working? The state is never shown by color alone: icon + word.
export default function StatusPage() {
  const { t } = useTranslation();
  usePageTitle(t('status.title'));
  const query = useQuery({
    queryKey: STATUS_KEY,
    queryFn: fetchStatus,
    refetchInterval: STATUS_REFRESH_MS,
    retry: false,
  });

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-bold">{t('status.title')}</h1>
      <p className="mt-1 text-muted">{t('status.intro')}</p>

      {query.isPending && <RowsSkeleton />}

      {query.isError && !query.data && (
        <Card className="mt-6" role="alert">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <Icon ok={false} />
            {t('status.loadError')}
          </p>
          <Button className="mt-3" variant="secondary" onClick={() => void query.refetch()}>
            {t('status.retry')}
          </Button>
        </Card>
      )}

      {query.data && <StatusCards status={query.data} checkedAt={query.dataUpdatedAt} />}
    </section>
  );
}

function StatusCards({ status, checkedAt }: { status: StatusDto; checkedAt: number }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const backup = status.lastBackup;
  const tooOld = backup ? checkedAt - new Date(backup.finishedAt).getTime() > TWO_DAYS_MS : true;

  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <StatusCard title={t('status.backend')}>
        <State ok={status.backend === 'ok'} />
      </StatusCard>
      <StatusCard title={t('status.database')}>
        <State ok={status.database === 'ok'} />
      </StatusCard>
      <StatusCard title={t('status.connections')}>
        <p className="text-2xl font-semibold">{formatNumber(status.liveConnections, language)}</p>
        <p className="mt-1 text-sm text-muted">{t('status.connectionsHint')}</p>
      </StatusCard>
      <StatusCard title={t('status.lastBackup')}>
        {backup ? (
          <>
            <p className="font-semibold">
              {t('status.backupAt', {
                date: formatDateTime(backup.finishedAt, language),
                ago: timeAgo(backup.finishedAt, language),
              })}
            </p>
            <p className="mt-1 text-sm text-muted">
              {t('status.backupSize', { size: formatFileSize(backup.sizeBytes, language) })}
            </p>
          </>
        ) : (
          <p className="font-semibold">{t('status.backupNone')}</p>
        )}
        {tooOld && (
          <p className="mt-2 flex items-start gap-2 text-sm font-medium text-amber">
            <span aria-hidden="true">⚠</span>
            <span>{backup ? t('status.backupOld') : t('status.backupMissing')}</span>
          </p>
        )}
      </StatusCard>
    </div>
  );
}

function StatusCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <div className="mt-2">{children}</div>
    </Card>
  );
}

function Icon({ ok }: { ok: boolean }) {
  return <span aria-hidden="true">{ok ? '✔' : '✖'}</span>;
}

function State({ ok }: { ok: boolean }) {
  const { t } = useTranslation();
  return (
    <p
      className={`flex items-center gap-2 text-lg font-semibold ${ok ? 'text-green-700' : 'text-danger'}`}
    >
      <Icon ok={ok} />
      {ok ? t('status.ok') : t('status.error')}
    </p>
  );
}
