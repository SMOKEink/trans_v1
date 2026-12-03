import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { backupOnlySchema, totpOnlySchema, type CodeOrBackupInput } from '@jotia/shared';
import { Alert, Button } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { TextField } from '../auth/TextField';

interface CodeEntryProps {
  // Throws the ApiError when the server refuses (we show it); returns when it worked.
  onSubmit: (input: CodeOrBackupInput) => Promise<void>;
  submitLabel: string;
  allowBackup: boolean; // offer "use a backup code instead"
}

// "Type the code of your authenticator app" (or a backup code), used by the login step and by
// the security page. Digits are always left-to-right, also in Arabic (dir="ltr").
export function CodeEntry({ onSubmit, submitLabel, allowBackup }: CodeEntryProps) {
  const { t } = useTranslation();
  const [backup, setBackup] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {/* key: switching mode starts a fresh form (no leftover text or errors) */}
      <CodeForm key={backup ? 'backup' : 'code'} backup={backup} {...{ onSubmit, submitLabel }} />
      {allowBackup ? (
        <button
          type="button"
          onClick={() => setBackup((value) => !value)}
          className="self-start text-sm font-medium text-green-700 underline"
        >
          {backup ? t('twoFactor.useAppCode') : t('twoFactor.useBackupCode')}
        </button>
      ) : null}
    </div>
  );
}

type FormValues = { code?: string; backupCode?: string };

function CodeForm({
  backup,
  onSubmit,
  submitLabel,
}: Pick<CodeEntryProps, 'onSubmit' | 'submitLabel'> & { backup: boolean }) {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<string | null>(null);
  const field = backup ? 'backupCode' : 'code';
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    // One form, two possible shapes: the schema of the current mode checks the one field shown.
    resolver: zodResolver(backup ? backupOnlySchema : totpOnlySchema) as Resolver<FormValues>,
    defaultValues: { [field]: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit(values as CodeOrBackupInput);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'INVALID_TWO_FACTOR_CODE') {
        const left = Number(error.details?.attemptsLeft);
        setFormError(
          Number.isFinite(left) && error.details?.attemptsLeft
            ? t('twoFactor.wrongCodeLeft', { count: left })
            : errorMessage(t, error),
        );
      } else {
        setFormError(errorMessage(t, error));
      }
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <TextField
        label={backup ? t('twoFactor.backupCodeLabel') : t('twoFactor.codeLabel')}
        hint={backup ? t('twoFactor.backupCodeHint') : t('twoFactor.codeHint')}
        dir="ltr"
        autoComplete={backup ? 'off' : 'one-time-code'}
        inputMode={backup ? 'text' : 'numeric'}
        maxLength={backup ? 20 : 6}
        error={fieldErrorMessage(t, errors[field]?.message)}
        {...register(field)}
      />
      {formError ? <Alert role="alert">{formError}</Alert> : null}
      <div>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
