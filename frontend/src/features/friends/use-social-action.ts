import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage } from '../../lib/errors';
import { FRIENDS_ROOT } from './friends-api';

// One friends / blocks action (accept, decline, remove, block…): a toast for the result of MY
// action, and every friends query is refetched afterwards (success or not, the server is right).
export function useSocialAction<R = unknown>(
  action: (userId: string) => Promise<R>,
  successMessageKey: (result: R) => string,
) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (result) => toast.success(t(successMessageKey(result))),
    onError: (error) => toast.error(errorMessage(t, error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: FRIENDS_ROOT }),
  });
}
