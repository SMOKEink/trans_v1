import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CodeOrBackupInput, TwoFactorSetupDto } from '@jotia/shared';
import { Badge, Button, Card, Dialog } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { BackupCodesPanel } from './BackupCodesPanel';
import { CodeEntry } from './CodeEntry';
import { copyText } from './backup-codes';
import {
  TWO_FACTOR_STATUS_KEY,
  disableRequest,
  enableRequest,
  fetchStatus,
  regenerateRequest,
  setupRequest,
} from './api';
import { formatDay } from '../../lib/format';

// Settings → Security → "Two-factor authentication".
// States: off → (setup: QR + key + first code) → (backup codes, once) → on → regenerate / disable.
type Step =
  | { name: 'idle' }
  | { name: 'setup'; setup: TwoFactorSetupDto }
  | { name: 'codes'; codes: string[] };

export function TwoFactorSection() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: TWO_FACTOR_STATUS_KEY, queryFn: fetchStatus });
  const [step, setStep] = useState<Step>({ name: 'idle' });
  const [dialog, setDialog] = useState<'regenerate' | 'disable' | null>(null);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: TWO_FACTOR_STATUS_KEY }),
      queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY }),
    ]);
  };

  const start = useMutation({
    mutationFn: setupRequest,
    onSuccess: (setup) => setStep({ name: 'setup', setup }),
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  const enable = async (input: CodeOrBackupInput) => {
    const { backupCodes } = await enableRequest(input.code ?? '');
    toast.success(t('twoFactor.toast.enabled'));
    setStep({ name: 'codes', codes: backupCodes });
    await refresh();
  };

  const regenerate = async (input: CodeOrBackupInput) => {
    const { backupCodes } = await regenerateRequest(input.code ?? '');
    toast.success(t('twoFactor.toast.regenerated'));
    setDialog(null);
    setStep({ name: 'codes', codes: backupCodes });
    await refresh();
  };

  const disable = async (input: CodeOrBackupInput) => {
    await disableRequest(input);
    toast.success(t('twoFactor.toast.disabled'));
    setDialog(null);
    await refresh();
  };

  const data = status.data;
  const enabledAt = data?.enabledAt ? formatDay(data.enabledAt, i18n.language) : null;

  return (
    <section aria-labelledby="two-factor-title" className="flex flex-col gap-3">
      <h2 id="two-factor-title" className="text-xl font-semibold">
        {t('twoFactor.title')}
      </h2>
      <p className="text-sm text-muted">{t('twoFactor.intro')}</p>
      {status.isError ? (
        <p role="alert" className="text-danger">
          {errorMessage(t, status.error)}
        </p>
      ) : null}

      {step.name === 'codes' ? (
        <BackupCodesPanel codes={step.codes} onDone={() => setStep({ name: 'idle' })} />
      ) : step.name === 'setup' ? (
        <SetupStep
          setup={step.setup}
          onEnable={enable}
          onCancel={() => setStep({ name: 'idle' })}
        />
      ) : data ? (
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={data.enabled ? 'green' : 'neutral'}>
              {data.enabled ? t('twoFactor.status.on') : t('twoFactor.status.off')}
            </Badge>
            {enabledAt ? (
              <span className="text-sm text-muted">
                {t('twoFactor.status.since', { date: enabledAt })}
              </span>
            ) : null}
          </div>
          {data.enabled ? (
            <>
              <p>{t('twoFactor.status.codesLeft', { count: data.backupCodesLeft })}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setDialog('regenerate')}>
                  {t('twoFactor.regenerate.button')}
                </Button>
                <Button variant="danger" onClick={() => setDialog('disable')}>
                  {t('twoFactor.disable.button')}
                </Button>
              </div>
            </>
          ) : (
            <div>
              <Button variant="primary" loading={start.isPending} onClick={() => start.mutate()}>
                {t('twoFactor.enable.button')}
              </Button>
            </div>
          )}
        </Card>
      ) : null}

      <Dialog
        open={dialog === 'regenerate'}
        onClose={() => setDialog(null)}
        title={t('twoFactor.regenerate.title')}
      >
        <p className="mb-3 text-sm text-text">{t('twoFactor.regenerate.intro')}</p>
        <CodeEntry
          onSubmit={regenerate}
          submitLabel={t('twoFactor.regenerate.submit')}
          allowBackup={false}
        />
      </Dialog>
      <Dialog
        open={dialog === 'disable'}
        onClose={() => setDialog(null)}
        title={t('twoFactor.disable.title')}
      >
        <p className="mb-3 text-sm text-text">{t('twoFactor.disable.intro')}</p>
        <CodeEntry onSubmit={disable} submitLabel={t('twoFactor.disable.submit')} allowBackup />
      </Dialog>
    </section>
  );
}

// Step 1 of the activation: scan the QR (or type the key), then prove it works with a first code.
function SetupStep({
  setup,
  onEnable,
  onCancel,
}: {
  setup: TwoFactorSetupDto;
  onEnable: (input: CodeOrBackupInput) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const copyKey = async () => {
    if (await copyText(setup.secret)) toast.success(t('twoFactor.enable.keyCopied'));
    else toast.error(t('twoFactor.codes.copyFailed'));
  };
  return (
    <Card className="flex flex-col gap-4">
      <h3 className="text-lg font-semibold">{t('twoFactor.enable.title')}</h3>
      <p className="text-sm text-text">{t('twoFactor.enable.scan')}</p>
      <img
        src={setup.qrDataUrl}
        alt={t('twoFactor.enable.qrAlt')}
        width={200}
        height={200}
        className="size-48 self-center rounded-md bg-white p-2"
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-text">{t('twoFactor.enable.orKey')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code
            dir="ltr"
            className="rounded-md bg-surface px-3 py-1 font-mono tracking-wider break-all"
          >
            {setup.secret}
          </code>
          <Button variant="secondary" size="sm" onClick={() => void copyKey()}>
            {t('twoFactor.enable.copyKey')}
          </Button>
        </div>
      </div>
      <CodeEntry
        onSubmit={onEnable}
        submitLabel={t('twoFactor.enable.submit')}
        allowBackup={false}
      />
      <div>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {t('twoFactor.cancel')}
        </Button>
      </div>
    </Card>
  );
}
