import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { signupSchema, type Language, type SignupInput } from '@jotia/shared';
import { currentLanguage } from '../../i18n';
import { ApiError } from '../../lib/api';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { useToast } from '../../components/toast/toast-context';
import { applyLoggedInUser, safeNext, signupRequest } from './auth-api';
import { FortyTwoButton } from '../oauth42/FortyTwoButton';
import { PasswordRules } from './PasswordRules';
import { AuthCard } from './AuthCard';
import { TextField } from './TextField';
import { primaryButton } from './button-looks';
import { Alert } from '../../components/ui';

export default function SignupPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.signup'));
  const toast = useToast();
  const navigate = useNavigate();
  const next = safeNext(useSearchParams()[0].get('next'));
  const { data: user } = useCurrentUser();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { email: '', username: '', password: '', language: 'EN' },
  });

  const password = useWatch({ control, name: 'password' });

  if (user) return <Navigate to={next} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      // The account starts in the language the visitor is reading right now.
      const language = currentLanguage().toUpperCase() as Language;
      const created = await signupRequest({ ...values, language });
      await applyLoggedInUser(created);
      toast.success(t('auth.signup.success'));
      void navigate(next, { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        for (const [field, code] of Object.entries(error.fields)) {
          if (field === 'email' || field === 'username' || field === 'password') {
            setError(field, { message: code });
          }
        }
      } else {
        setFormError(errorMessage(t, error));
      }
    }
  });

  return (
    <AuthCard title={t('auth.signup.title')} subtitle={t('auth.signup.subtitle')}>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextField
          label={t('auth.fields.username')}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          hint={t('auth.signup.usernameHint')}
          error={fieldErrorMessage(t, errors.username?.message)}
          {...register('username')}
        />
        <TextField
          label={t('auth.fields.email')}
          type="email"
          autoComplete="email"
          error={fieldErrorMessage(t, errors.email?.message)}
          {...register('email')}
        />
        <TextField
          label={t('auth.fields.password')}
          type="password"
          autoComplete="new-password"
          hint={<PasswordRules password={password} />}
          error={fieldErrorMessage(t, errors.password?.message)}
          {...register('password')}
        />
        {formError ? <Alert role="alert">{formError}</Alert> : null}
        <button type="submit" disabled={isSubmitting} className={`${primaryButton} mt-2 w-full`}>
          {t('auth.signup.submit')}
        </button>
      </form>
      <FortyTwoButton next={next} mode="signup" />
      <p className="mt-6 text-center text-sm text-text">
        {t('auth.signup.haveAccount')}{' '}
        <Link to="/login" className="font-medium text-green-700 underline">
          {t('pages.login')}
        </Link>
      </p>
    </AuthCard>
  );
}
