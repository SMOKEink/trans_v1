import type { DeleteAccountInput } from '@jotia/shared';
import { api } from '../../lib/api';

// DELETE /api/account: anonymizes the account of the logged-in user (answer: 204).
export const deleteAccountRequest = (input: DeleteAccountInput) =>
  api<void>('/account', { method: 'DELETE', body: input });
