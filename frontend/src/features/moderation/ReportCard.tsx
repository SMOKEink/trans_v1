import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ReportDto } from '@jotia/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  DEFAULT_LISTING_IMAGE,
  StatusBadge,
} from '../../components/ui';
import { formatDate, timeAgo } from '../../lib/format';
import { RoleBadge, StatusBadges } from '../admin/badges';
import { BanUserDialog, HandleReportDialog, RemoveListingDialog } from './ModerationDialogs';

type Dialogs = 'remove' | 'ban' | 'resolve' | 'dismiss' | null;

// One report of the queue. Only the actions the server's `flags` allow are shown (rank rule); the
// server checks them again on every call. The comment is user content: shown as written.
export function ReportCard({ report }: { report: ReportDto }) {
  const { t, i18n } = useTranslation();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const close = () => setDialog(null);
  const { target, flags } = report;
  const open = report.status === 'OPEN';
  const reporterName = report.reporter.username ?? t('admin.deletedUser');

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="amber">{t(`reports.reasons.${report.reason}`)}</Badge>
        <span className="text-sm text-text">
          {t('moderation.reportedBy', { name: reporterName })} ·{' '}
          {timeAgo(report.createdAt, i18n.language)}
        </span>
        {report.otherOpenReports > 0 && open ? (
          <Badge tone="danger">
            {t('moderation.otherReports', { count: report.otherOpenReports })}
          </Badge>
        ) : null}
      </div>

      {report.comment ? (
        <p
          dir="auto"
          className="whitespace-pre-line break-words rounded-md bg-surface px-3 py-2 text-ink"
        >
          {report.comment}
        </p>
      ) : (
        <p className="text-sm text-muted">{t('moderation.noComment')}</p>
      )}

      {target.type === 'listing' ? (
        <div className="flex items-center gap-3 rounded-md border border-line p-2">
          <img
            src={target.listing.thumbUrl ?? DEFAULT_LISTING_IMAGE}
            alt=""
            className="size-16 shrink-0 rounded-md object-cover"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <Link
              to={`/listings/${target.listing.id}`}
              className="break-words font-semibold text-green-700 underline"
            >
              {target.listing.title}
            </Link>
            <span className="flex flex-wrap items-center gap-2 text-sm text-text">
              <StatusBadge status={target.listing.status} />
              {t('moderation.seller', {
                name: target.listing.sellerUsername ?? t('admin.deletedUser'),
              })}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-md border border-line p-2">
          <Avatar src={null} name={target.user.username ?? '?'} size="md" />
          <div className="flex min-w-0 flex-col gap-1">
            <Link
              to={`/admin/users/${target.user.id}`}
              className="break-all font-semibold text-green-700 underline"
            >
              {target.user.username ?? t('admin.deletedUser')}
            </Link>
            <span className="flex flex-wrap items-center gap-1.5">
              <RoleBadge role={target.user.role} />
              <StatusBadges
                bannedAt={target.user.bannedAt}
                deletedAt={target.user.deleted ? report.createdAt : null}
              />
            </span>
          </div>
        </div>
      )}

      {!open ? (
        <p className="text-sm text-text">
          {t(`moderation.handled.${report.status}`, {
            name: report.handledBy?.username ?? t('admin.deletedUser'),
            date: report.handledAt ? formatDate(report.handledAt, i18n.language) : '',
          })}
          {report.resolutionNote ? (
            <span className="break-words">
              {' '}
              — {t('moderation.note')}: {report.resolutionNote}
            </span>
          ) : null}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {target.type === 'listing' && flags.canRemoveListing ? (
            <Button variant="danger" size="sm" onClick={() => setDialog('remove')}>
              {t('moderation.actions.removeListing')}
            </Button>
          ) : null}
          {target.type === 'user' && flags.canBanUser ? (
            <Button variant="danger" size="sm" onClick={() => setDialog('ban')}>
              {t('moderation.actions.banUser')}
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => setDialog('resolve')}>
            {t('moderation.actions.resolve')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDialog('dismiss')}>
            {t('moderation.actions.dismiss')}
          </Button>
        </div>
      )}

      {target.type === 'listing' ? (
        <RemoveListingDialog
          listingId={target.listing.id}
          reportId={report.id}
          defaultReason={t(`reports.reasons.${report.reason}`)}
          open={dialog === 'remove'}
          onClose={close}
        />
      ) : (
        <BanUserDialog
          userId={target.user.id}
          username={target.user.username ?? ''}
          open={dialog === 'ban'}
          onClose={close}
        />
      )}
      <HandleReportDialog
        reportId={report.id}
        action="resolve"
        open={dialog === 'resolve'}
        onClose={close}
      />
      <HandleReportDialog
        reportId={report.id}
        action="dismiss"
        open={dialog === 'dismiss'}
        onClose={close}
      />
    </Card>
  );
}
