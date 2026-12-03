import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { currentLanguage } from '../../i18n';
import { buttonClasses } from '../../components/ui';

// "Log in with 42" (design 03 A3). It is a normal LINK, not a fetch: the browser must really
// travel to 42 and come back. When the server has no 42 credentials the button is disabled.
const FORTY_TWO_STATUS_KEY = ['oauth42', 'status'] as const;

export function FortyTwoButton({ next, mode }: { next: string; mode: 'login' | 'signup' }) {
  const { t } = useTranslation();
  const status = useQuery({
    queryKey: FORTY_TWO_STATUS_KEY,
    queryFn: () => api<{ available: boolean }>('/auth/42/status'),
    staleTime: 60_000,
  });
  const label = mode === 'login' ? t('oauth42.button') : t('oauth42.buttonSignup');
  const looks = `${buttonClasses('secondary', 'md')} w-full`;

  return (
    <div className="mt-6 flex flex-col gap-2">
      <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {t('oauth42.or')}
      </p>
      {status.data?.available ? (
        <a
          href={`/api/auth/42?next=${encodeURIComponent(next)}&lang=${currentLanguage()}`}
          className={looks}
        >
          {label}
        </a>
      ) : (
        <>
          <button type="button" disabled aria-describedby="oauth42-hint" className={looks}>
            {label}
          </button>
          {status.data ? (
            <p id="oauth42-hint" className="text-center text-sm text-muted">
              {t('oauth42.unavailableHint')}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
