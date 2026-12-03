import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../components/toast/toast-context';
import { SESSIONS_KEY, endSessionRequest, fetchSessions, logoutOthersRequest } from './auth-api';
import { secondaryButton } from './button-looks';
import { formatDateTime } from '../../lib/format';

// "Where am I logged in?" with a "log out" button for each browser and one for all the others.
export function SessionsList() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: SESSIONS_KEY, queryFn: fetchSessions });

  const endOne = useMutation({
    mutationFn: endSessionRequest,
    onSuccess: async (_data, id) => {
      const wasCurrent = sessions.data?.find((s) => s.id === id)?.current;
      if (wasCurrent) {
        // We just logged ourselves out.
        queryClient.setQueryData(CURRENT_USER_KEY, null);
        void navigate('/login', { replace: true });
        return;
      }
      toast.success(t('auth.sessions.ended'));
      await queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  const endOthers = useMutation({
    mutationFn: logoutOthersRequest,
    onSuccess: async () => {
      toast.success(t('auth.sessions.endedOthers'));
      await queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  const list = sessions.data ?? [];
  return (
    <section aria-labelledby="sessions-title" className="flex flex-col gap-3">
      <h2 id="sessions-title" className="text-xl font-semibold">
        {t('auth.sessions.title')}
      </h2>
      <p className="text-sm text-muted">{t('auth.sessions.intro')}</p>
      {sessions.isError ? <p role="alert">{errorMessage(t, sessions.error)}</p> : null}
      <ul className="flex flex-col gap-2">
        {list.map((session) => (
          <li
            key={session.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2"
          >
            <div>
              <p className="font-medium">
                {session.browser === 'Unknown'
                  ? t('auth.sessions.unknownBrowser')
                  : session.browser}
                {session.current ? (
                  <span className="ms-2 rounded bg-green-50 px-2 py-0.5 text-xs text-green-700">
                    {t('auth.sessions.current')}
                  </span>
                ) : null}
              </p>
              <p className="text-sm text-muted">
                {t('auth.sessions.lastActive', {
                  date: formatDateTime(session.lastActiveAt, i18n.language),
                })}
              </p>
            </div>
            <button
              type="button"
              className={secondaryButton}
              disabled={endOne.isPending}
              onClick={() => endOne.mutate(session.id)}
            >
              {t('auth.sessions.logout')}
            </button>
          </li>
        ))}
      </ul>
      {list.length > 1 ? (
        <div>
          <button
            type="button"
            className={secondaryButton}
            disabled={endOthers.isPending}
            onClick={() => endOthers.mutate()}
          >
            {t('auth.sessions.logoutOthers')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
