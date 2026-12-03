import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { changeEmailSchema, type ChangeEmailInput } from '@jotia/shared';
import { ApiError } from '../../lib/api';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { useToast } from '../../components/toast/toast-context';
import { changeEmailRequest } from './auth-api';
import { TextField } from './TextField';
import { primaryButton } from './button-looks';
import { Alert } from '../../components/ui';

export function ChangeEmailForm({ currentEmail }: { currentEmail: string | null }) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangeEmailInput>({
    resolver: zodResolver(changeEmailSchema),
    defaultValues: { currentPassword: '', email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const user = await changeEmailRequest(values);
      queryClient.setQueryData(CURRENT_USER_KEY, user);
      reset();
      toast.success(t('auth.email.success'));
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        for (const [field, code] of Object.entries(error.fields)) {
          if (field === 'email' || field === 'currentPassword') setError(field, { message: code });
        }
      } else {
        setFormError(errorMessage(t, error));
      }
    }
  });

  return (
    <section aria-labelledby="email-title" className="flex flex-col gap-3">
      <h2 id="email-title" className="text-xl font-semibold">
        {t('auth.email.title')}
      </h2>
      <p className="text-sm text-muted">{t('auth.email.current', { email: currentEmail })}</p>
      <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
        <TextField
          label={t('auth.fields.newEmail')}
          type="email"
          autoComplete="email"
          error={fieldErrorMessage(t, errors.email?.message)}
          {...register('email')}
        />
        <TextField
          label={t('auth.fields.currentPassword')}
          type="password"
          autoComplete="current-password"
          error={fieldErrorMessage(t, errors.currentPassword?.message)}
          {...register('currentPassword')}
        />
        {formError ? <Alert role="alert">{formError}</Alert> : null}
        <div>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {t('auth.email.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}
