import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LIMITS, createApiKeySchema, type ApiKeyDto, type CreateApiKeyInput } from '@jotia/shared';
import { Badge, Button, Card, Dialog, EmptyState } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { TextField } from '../auth/TextField';
import {
  API_KEYS_KEY,
  createApiKeyRequest,
  fetchApiKeys,
  revokeApiKeyRequest,
} from './api-keys-api';
import { NewKeyDialog } from './NewKeyDialog';
import { formatDateTime, isolate } from '../../lib/format';

// Example shown as code: not translated (it is what you type in a terminal).
const CURL_EXAMPLE = `curl -H "X-API-Key: jotia_..." https://localhost:8443/api/public/v1/listings`;

// Settings → API keys. The server always checks the login; this redirect is comfort only.
export default function ApiKeysPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.settingsApiKeys'));
  const location = useLocation();
  const { data: user } = useCurrentUser();

  if (user === null) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!user) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;
  return <ApiKeysContent />;
}

function ApiKeysContent() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [secret, setSecret] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useState<ApiKeyDto | null>(null);
  const keys = useQuery({ queryKey: API_KEYS_KEY, queryFn: fetchApiKeys });

  const list = keys.data ?? [];
  const activeCount = list.filter((key) => !key.revokedAt).length;
  const limitReached = activeCount >= LIMITS.apiKeysPerUser;

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateApiKeyInput>({
    resolver: zodResolver(createApiKeySchema),
    defaultValues: { name: '' },
  });

  const create = useMutation({
    mutationFn: createApiKeyRequest,
    onSuccess: async (created) => {
      setSecret(created.key); // shown once, then forgotten
      reset();
      toast.success(t('apiKeys.createdToast'));
      await queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.fields?.name) {
        setError('name', { message: error.fields.name });
      } else {
        toast.error(errorMessage(t, error));
      }
      await queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });
    },
  });

  const revoke = useMutation({
    mutationFn: revokeApiKeyRequest,
    onSuccess: async () => {
      toast.success(t('apiKeys.revokedToast'));
      await queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{t('pages.settingsApiKeys')}</h1>
        <p className="text-text">{t('apiKeys.intro')}</p>
        <a
          href="/api/public/docs"
          target="_blank"
          rel="noopener"
          className="w-fit font-medium text-green-700 underline"
        >
          {t('apiKeys.docsLink')}
        </a>
      </header>

      <section aria-labelledby="keys-list-title" className="flex flex-col gap-3">
        <h2 id="keys-list-title" className="text-xl font-semibold">
          {t('apiKeys.listTitle')}
        </h2>
        {keys.isError ? <p role="alert">{errorMessage(t, keys.error)}</p> : null}
        {keys.isSuccess && list.length === 0 ? (
          <EmptyState title={t('apiKeys.empty')} headingLevel="h3" />
        ) : (
          <ul className="flex flex-col gap-2">
            {list.map((key) => (
              <li key={key.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3 !p-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <span dir="auto" className="break-all">
                        {key.name}
                      </span>
                      <Badge tone={key.revokedAt ? 'danger' : 'green'}>
                        {key.revokedAt ? t('apiKeys.revoked') : t('apiKeys.active')}
                      </Badge>
                    </p>
                    <p className="text-sm text-muted">
                      {t('apiKeys.prefix')}{' '}
                      <code dir="ltr" className="font-mono">
                        {key.prefix}…
                      </code>
                    </p>
                    <p className="text-sm text-muted">
                      {t('apiKeys.created', { date: formatDateTime(key.createdAt, i18n.language) })}
                      {' · '}
                      {key.lastUsedAt
                        ? t('apiKeys.lastUsed', {
                            date: formatDateTime(key.lastUsedAt, i18n.language),
                          })
                        : t('apiKeys.neverUsed')}
                    </p>
                  </div>
                  {key.revokedAt ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={revoke.isPending}
                      onClick={() => setToRevoke(key)}
                      aria-label={`${t('apiKeys.revoke')} ${key.name}`}
                    >
                      {t('apiKeys.revoke')}
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="keys-create-title" className="flex flex-col gap-3">
        <h2 id="keys-create-title" className="text-xl font-semibold">
          {t('apiKeys.createTitle')}
        </h2>
        {limitReached ? (
          <p className="rounded-md bg-surface px-3 py-2 text-text">{t('apiKeys.limitReached')}</p>
        ) : null}
        <form
          onSubmit={(event) => void handleSubmit((values) => create.mutate(values.name))(event)}
          noValidate
          className="flex flex-col gap-3"
        >
          <TextField
            label={t('apiKeys.name')}
            hint={t('apiKeys.nameHint')}
            maxLength={50}
            autoComplete="off"
            disabled={limitReached}
            error={fieldErrorMessage(t, errors.name?.message)}
            {...register('name')}
          />
          <div>
            <Button type="submit" loading={create.isPending} disabled={limitReached}>
              {t('apiKeys.create')}
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="keys-howto-title" className="flex flex-col gap-2">
        <h2 id="keys-howto-title" className="text-xl font-semibold">
          {t('apiKeys.howTo')}
        </h2>
        <p className="text-text">{t('apiKeys.howToText')}</p>
        <pre dir="ltr" className="overflow-x-auto rounded-md bg-ink px-3 py-2 text-sm text-white">
          <code>{CURL_EXAMPLE}</code>
        </pre>
      </section>

      <NewKeyDialog secret={secret} onClose={() => setSecret(null)} />

      <Dialog
        open={toRevoke !== null}
        onClose={() => setToRevoke(null)}
        title={t('apiKeys.revokeTitle')}
      >
        <p className="text-text">
          {t('apiKeys.revokeText', { name: isolate(toRevoke?.name ?? '', i18n.language) })}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setToRevoke(null)}>
            {t('apiKeys.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (toRevoke) revoke.mutate(toRevoke.id);
              setToRevoke(null);
            }}
          >
            {t('apiKeys.revokeConfirm')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
