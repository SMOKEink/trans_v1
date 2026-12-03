import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { z, type CurrentUserDto } from '@jotia/shared';
import { Alert, Button, Dialog, Field, Input } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { deleteAccountRequest } from './account-api';

// Settings → "Delete my account" (danger zone). Design A3 re-confirmation: email accounts type their
// password; 42 accounts type their username (+ a 2FA code when 2FA is on).
export function DeleteAccountSection({ user }: { user: CurrentUserDto }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="delete-account-title"
      className="flex flex-col gap-3 rounded-md border-2 border-danger p-4"
    >
      <h2 id="delete-account-title" className="text-xl font-semibold text-danger">
        {t('account.delete.title')}
      </h2>
      <p className="text-text">{t('account.delete.intro')}</p>
      <ul className="list-disc ps-5 text-text">
        <li>{t('account.delete.wiped')}</li>
        <li>{t('account.delete.removed')}</li>
        <li>{t('account.delete.stays')}</li>
      </ul>
      {user.role === 'SUPER_ADMIN' ? (
        <p role="note" className="rounded-md bg-surface px-3 py-2 text-text">
          {t('account.delete.superAdmin')}
        </p>
      ) : (
        <div>
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t('account.delete.open')}
          </Button>
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={t('account.delete.dialogTitle')}>
        <DeleteForm user={user} onClose={() => setOpen(false)} />
      </Dialog>
    </section>
  );
}

function DeleteForm({ user, onClose }: { user: CurrentUserDto; onClose: () => void }) {
  const { t } = useTranslation();
  const isEmail = user.authProvider === 'EMAIL';
  const needsCode = !isEmail && user.twoFactorEnabled;
  const [formError, setFormError] = useState<string | null>(null);

  // The form only checks that the right box is filled (the server checks the real value).
  const schema = isEmail
    ? z.strictObject({ password: z.string().min(1, 'REQUIRED') })
    : z.strictObject({
        confirmUsername: z
          .string()
          .trim()
          .refine((value) => value.toLowerCase() === user.username, 'WRONG_CONFIRMATION'),
        twoFactorCode: needsCode ? z.string().trim().min(1, 'REQUIRED') : z.string().optional(),
      });
  type Values = { password?: string; confirmUsername?: string; twoFactorCode?: string };
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) as unknown as Resolver<Values> });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await deleteAccountRequest(values);
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        for (const [field, code] of Object.entries(error.fields)) {
          if (field === 'password' || field === 'confirmUsername' || field === 'twoFactorCode') {
            setError(field, { message: code });
          }
        }
      } else {
        setFormError(errorMessage(t, error));
      }
      return;
    }
    // The server already killed every session. A FULL page load to the home page drops every cached
    // query of the deleted account at once (an in-app navigation could race with a refetch of
    // "who am I" and the page's login guard). The app shell shows the goodbye toast (?accountDeleted=1).
    onClose();
    window.location.assign('/?accountDeleted=1');
  });

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <Alert>{t('account.delete.warning')}</Alert>
      {isEmail ? (
        <Field
          label={t('account.delete.password')}
          error={fieldErrorMessage(t, errors.password?.message)}
        >
          {(input) => (
            <Input
              type="password"
              autoComplete="current-password"
              {...input}
              {...register('password')}
            />
          )}
        </Field>
      ) : (
        <>
          <Field
            label={t('account.delete.typeUsername', { name: user.username })}
            error={fieldErrorMessage(t, errors.confirmUsername?.message)}
          >
            {(input) => (
              <Input
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                {...input}
                {...register('confirmUsername')}
              />
            )}
          </Field>
          {needsCode ? (
            <Field
              label={t('account.delete.twoFactorCode')}
              error={fieldErrorMessage(t, errors.twoFactorCode?.message)}
            >
              {(input) => (
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  {...input}
                  {...register('twoFactorCode')}
                />
              )}
            </Field>
          ) : null}
        </>
      )}
      {formError ? <Alert role="alert">{formError}</Alert> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('account.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={isSubmitting}>
          {t('account.delete.confirm')}
        </Button>
      </div>
    </form>
  );
}
