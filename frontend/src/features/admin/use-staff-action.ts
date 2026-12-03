import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../components/toast/toast-context';
import { adminErrorMessage } from './admin-errors';

// One staff action (ban, edit, role…): run the request, show a toast, refresh the lists and the
// audit log. The server answers with the fresh user detail: the page shows it at once.
export function useStaffAction<Variables, Result>(
  request: (variables: Variables) => Promise<Result>,
  successKey: string,
  onDone?: (result: Result) => void,
) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: async (result) => {
      toast.success(t(successKey));
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      onDone?.(result);
    },
    onError: (error) => toast.error(adminErrorMessage(t, error)),
  });
}
