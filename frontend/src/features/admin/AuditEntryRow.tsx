import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { AuditEntryDto } from '@jotia/shared';
import { formatDateTime } from '../../lib/format';

// One audit-log line: "<actor> → <action> → <target>" plus its details in plain words.
// The log stores a code + non-secret facts; THIS file turns them into the reader's language.

const text = (value: unknown) => (typeof value === 'string' ? value : '');

// Details as readable "label: value" pieces. Unknown keys are shown with their raw name.
function auditDetails(t: TFunction, details: Record<string, unknown>): string[] {
  const role = (value: unknown) => t(`admin.roles.${text(value)}`, { defaultValue: text(value) });
  const lines: string[] = [];
  for (const [key, value] of Object.entries(details)) {
    let shown: string;
    if (key === 'oldRole' || key === 'newRole' || key === 'role') shown = role(value);
    else if (key === 'fields' && Array.isArray(value)) {
      shown = value
        .map((field) => t(`admin.audit.fields.${text(field)}`, { defaultValue: text(field) }))
        .join(', ');
    } else if (value === null || value === undefined || value === '') continue;
    else shown = typeof value === 'object' ? JSON.stringify(value) : String(value);
    lines.push(`${t(`admin.audit.keys.${key}`, { defaultValue: key })}: ${shown}`);
  }
  return lines;
}

function Person({ person }: { person: { id: string; username: string | null } }) {
  const { t } = useTranslation();
  if (person.username === null) {
    return <span className="italic">{t('admin.deletedUser')}</span>;
  }
  return (
    <Link to={`/admin/users/${person.id}`} className="font-medium text-green-700 underline">
      {person.username}
    </Link>
  );
}

export function AuditEntryRow({ entry }: { entry: AuditEntryDto }) {
  const { t, i18n } = useTranslation();
  const details = auditDetails(t, entry.details);
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line bg-white px-3 py-2">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Person person={entry.actor} />
        <span className="font-semibold">
          {t(`admin.audit.actions.${entry.action}`, { defaultValue: entry.action })}
        </span>
        {entry.target ? (
          <>
            <span aria-hidden="true" className="text-muted rtl:-scale-x-100">
              →
            </span>
            <Person person={entry.target} />
          </>
        ) : null}
      </p>
      {details.length > 0 ? (
        <p className="break-words text-sm text-text">{details.join(' · ')}</p>
      ) : null}
      <time dateTime={entry.createdAt} className="text-xs text-muted">
        {formatDateTime(entry.createdAt, i18n.language)}
      </time>
    </li>
  );
}
