import { useTranslation } from 'react-i18next';
import type { Role } from '@jotia/shared';
import { Badge, type BadgeTone } from '../../components/ui/Badge';

const roleTone: Record<Role, BadgeTone> = {
  USER: 'outline',
  MODERATOR: 'green',
  ADMIN: 'ink',
  SUPER_ADMIN: 'ink',
};

export function RoleBadge({ role }: { role: Role }) {
  const { t } = useTranslation();
  return <Badge tone={roleTone[role]}>{t(`admin.roles.${role}`)}</Badge>;
}

// Banned / Deleted. A deleted account shows only "Deleted" (the ban no longer matters).
export function StatusBadges({
  bannedAt,
  deletedAt,
}: {
  bannedAt: string | null;
  deletedAt: string | null;
}) {
  const { t } = useTranslation();
  if (deletedAt) return <Badge tone="danger">{t('admin.status.deleted')}</Badge>;
  if (bannedAt) return <Badge tone="danger">{t('admin.status.banned')}</Badge>;
  return null;
}
