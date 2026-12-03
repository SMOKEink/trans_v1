import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { changePasswordSchema, type ChangePasswordInput } from '@jotia/shared';
import { ApiError } from '../../lib/api';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { useToast } from '../../components/toast/toast-context';
import { SESSIONS_KEY, changePasswordRequest } from './auth-api';
import { PasswordRules } from './PasswordRules';
import { TextField } from './TextField';
import { primaryButton } from './button-looks';
import { Alert } from '../../components/ui';

export function ChangePasswordForm() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const password = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await changePasswordRequest(values);
      reset();
      toast.success(t('auth.password.success'));
      await queryClient.invalidateQueries({ queryKey: SESSIONS_KEY }); // other sessions are gone
    } catch (error) {
      const code = error instanceof ApiError ? error.fields?.currentPassword : undefined;
      if (code) setError('currentPassword', { message: code });
      else setFormError(errorMessage(t, error));
    }
  });

  return (
    <section aria-labelledby="password-title" className="flex flex-col gap-3">
      <h2 id="password-title" className="text-xl font-semibold">
        {t('auth.password.title')}
      </h2>
      <p className="text-sm text-muted">{t('auth.password.intro')}</p>
      <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
        <TextField
          label={t('auth.fields.currentPassword')}
          type="password"
          autoComplete="current-password"
          error={fieldErrorMessage(t, errors.currentPassword?.message)}
          {...register('currentPassword')}
        />
        <TextField
          label={t('auth.fields.newPassword')}
          type="password"
          autoComplete="new-password"
          hint={<PasswordRules password={password} />}
          error={fieldErrorMessage(t, errors.newPassword?.message)}
          {...register('newPassword')}
        />
        {formError ? <Alert role="alert">{formError}</Alert> : null}
        <div>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {t('auth.password.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}
