import { useTranslation } from 'react-i18next';
import { Button, Card } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { copyText, downloadBackupCodes } from './backup-codes';

// The 10 backup codes, shown ONCE. The server keeps only their hashes: if the user leaves
// without saving them, the only fix is to generate new ones.
export function BackupCodesPanel({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();

  const copy = async () => {
    const ok = await copyText(codes.join('\n'));
    if (ok) toast.success(t('twoFactor.codes.copied'));
    else toast.error(t('twoFactor.codes.copyFailed'));
  };

  return (
    <Card className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{t('twoFactor.codes.title')}</h3>
      <p className="text-sm text-text">{t('twoFactor.codes.intro')}</p>
      <ul
        dir="ltr"
        className="grid grid-cols-2 gap-2 font-mono text-lg"
        aria-label={t('twoFactor.codes.title')}
      >
        {codes.map((code) => (
          <li key={code} className="rounded-md bg-surface px-3 py-1 text-center">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          {t('twoFactor.codes.copy')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => downloadBackupCodes(codes, t('twoFactor.codes.fileHeader'))}
        >
          {t('twoFactor.codes.download')}
        </Button>
        <Button variant="primary" onClick={onDone}>
          {t('twoFactor.codes.saved')}
        </Button>
      </div>
    </Card>
  );
}
