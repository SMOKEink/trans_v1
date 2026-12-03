import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  BIO_MAX,
  updateProfileSchema,
  type CurrentUserDto,
  type UpdateProfileInput,
} from '@jotia/shared';
import { Alert, Button, Field, Input, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { updateProfileRequest } from './profile-api';

// Username + bio. The SAME schema as the server (shared/src/profile.ts) checks the form.
export function ProfileForm({ user }: { user: CurrentUserDto }) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { username: user.username, bio: user.bio },
  });
  const bio = useWatch({ control, name: 'bio' }) ?? '';

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const updated = await updateProfileRequest(values);
      queryClient.setQueryData(CURRENT_USER_KEY, updated);
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      reset({ username: updated.username, bio: updated.bio });
      toast.success(t('profile.form.saved'));
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        for (const [field, code] of Object.entries(error.fields)) {
          if (field === 'username' || field === 'bio') setError(field, { message: code });
        }
      } else {
        setFormError(errorMessage(t, error));
      }
    }
  });

  return (
    <section aria-labelledby="profile-title" className="flex flex-col gap-3">
      <h2 id="profile-title" className="text-xl font-semibold">
        {t('profile.form.title')}
      </h2>
      <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
        <Field
          label={t('profile.form.username')}
          hint={t('profile.form.usernameHint')}
          error={fieldErrorMessage(t, errors.username?.message)}
        >
          {(input) => (
            <Input
              autoComplete="username"
              spellCheck={false}
              {...input}
              {...register('username')}
            />
          )}
        </Field>
        <Field
          label={t('profile.form.bio')}
          hint={t('profile.form.bioCount', { count: bio.length, max: BIO_MAX })}
          error={fieldErrorMessage(t, errors.bio?.message)}
        >
          {(input) => <Textarea rows={4} {...input} {...register('bio')} />}
        </Field>
        {formError ? <Alert role="alert">{formError}</Alert> : null}
        <div>
          <Button type="submit" loading={isSubmitting}>
            {t('profile.form.save')}
          </Button>
        </div>
      </form>
    </section>
  );
}
