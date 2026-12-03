import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CodeOrBackupInput } from '@jotia/shared';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { useToast } from '../../components/toast/toast-context';
import { applyLoggedInUser, safeNext } from '../auth/auth-api';
import { CodeEntry } from './CodeEntry';
import { completeLoginRequest } from './api';
import { AuthCard } from '../auth/AuthCard';

// Second step of the login: the password was right, now the code (design 03 A3 → 2FA).
// The page cannot know if a pending session exists (the cookie is httpOnly): the server answers.
export default function TwoFactorLoginPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.login2fa'));
  const toast = useToast();
  const navigate = useNavigate();
  const params = useSearchParams()[0];
  const next = safeNext(params.get('next'));

  const submit = async (input: CodeOrBackupInput) => {
    try {
      const user = await completeLoginRequest(input);
      await applyLoggedInUser(user); // the user's language, fresh current user
      toast.success(t('auth.login.success', { username: user.username }));
      void navigate(next, { replace: true });
    } catch (error) {
      // 5 wrong codes, 5 minutes passed, or no pending login: start again from the password.
      if (
        error instanceof ApiError &&
        (error.code === 'TWO_FACTOR_CANCELLED' || error.code === 'UNAUTHENTICATED')
      ) {
        toast.error(errorMessage(t, error));
        void navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
        return;
      }
      throw error; // wrong code: the form shows it
    }
  };

  return (
    <AuthCard title={t('twoFactor.login.title')}>
      <p className="mt-2 text-text">{t('twoFactor.login.intro')}</p>
      <div className="mt-6">
        <CodeEntry onSubmit={submit} submitLabel={t('twoFactor.login.submit')} allowBackup />
      </div>
    </AuthCard>
  );
}
