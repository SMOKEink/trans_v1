import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { loginSchema, type LoginInput } from '@jotia/shared';
import { ApiError } from '../../lib/api';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { useToast } from '../../components/toast/toast-context';
import { applyLoggedInUser, loginRequest, safeNext } from './auth-api';
import { FortyTwoButton } from '../oauth42/FortyTwoButton';
import { AuthCard } from './AuthCard';
import { TextField } from './TextField';
import { primaryButton } from './button-looks';
import { isolate } from '../../lib/format';
import { Alert } from '../../components/ui';

const FORTY_TWO_ERRORS = [
  'OAUTH_STATE_INVALID',
  'OAUTH_DENIED',
  'ACCOUNT_BANNED',
  'FORTY_TWO_UNAVAILABLE',
];

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  usePageTitle(t('pages.login'));
  const toast = useToast();
  const navigate = useNavigate();
  const params = useSearchParams()[0];
  const next = safeNext(params.get('next'));
  // Coming back from the 42 login with a problem: /login?error=CODE (only known codes are shown).
  const returned = params.get('error');
  const returnedError = FORTY_TWO_ERRORS.includes(returned ?? '') ? returned : null;
  const { data: user } = useCurrentUser();
  const [formError, setFormError] = useState<string | null>(null);
  const [banReason, setBanReason] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  if (user) return <Navigate to={next} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setBanReason(null);
    try {
      const loggedIn = await loginRequest(values);
      if ('twoFactorRequired' in loggedIn) {
        // The password was right but the account has 2FA: second step on its own page.
        void navigate(`/login/2fa?next=${encodeURIComponent(next)}`, { replace: true });
        return;
      }
      await applyLoggedInUser(loggedIn);
      toast.success(t('auth.login.success', { username: loggedIn.username }));
      void navigate(next, { replace: true });
    } catch (error) {
      setFormError(errorMessage(t, error));
      if (error instanceof ApiError && error.code === 'ACCOUNT_BANNED') {
        setBanReason(error.details?.reason || null);
      }
    }
  });

  return (
    <AuthCard title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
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
          autoComplete="current-password"
          error={fieldErrorMessage(t, errors.password?.message)}
          {...register('password')}
        />
        {returnedError && !formError ? (
          <Alert role="alert">
            <p>{t(`errors.${returnedError}`)}</p>
            {returnedError === 'ACCOUNT_BANNED' && params.get('reason') ? (
              <p>
                {t('auth.login.banReason', {
                  reason: isolate(params.get('reason') ?? '', i18n.language),
                })}
              </p>
            ) : null}
          </Alert>
        ) : null}
        {formError ? (
          <Alert role="alert">
            <p>{formError}</p>
            {banReason ? (
              <p>{t('auth.login.banReason', { reason: isolate(banReason, i18n.language) })}</p>
            ) : null}
          </Alert>
        ) : null}
        <button type="submit" disabled={isSubmitting} className={`${primaryButton} mt-2 w-full`}>
          {t('auth.login.submit')}
        </button>
      </form>
      <FortyTwoButton next={next} mode="login" />
      <p className="mt-6 text-center text-sm text-text">
        {t('auth.login.noAccount')}{' '}
        <Link to="/signup" className="font-medium text-green-700 underline">
          {t('pages.signup')}
        </Link>
      </p>
    </AuthCard>
  );
}
