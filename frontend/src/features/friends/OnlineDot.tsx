import { useTranslation } from 'react-i18next';

// Green dot = online. The state is also written as text (never colour alone).
export function OnlineDot({ online }: { online: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span
        aria-hidden="true"
        className={`size-2.5 rounded-full ${online ? 'bg-green-600' : 'bg-muted/40'}`}
      />
      <span className={online ? 'text-green-700' : 'text-muted'}>
        {online ? t('friends.online') : t('friends.offline')}
      </span>
    </span>
  );
}
