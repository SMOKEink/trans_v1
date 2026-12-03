import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { REPORT_COMMENT_MAX, z } from '@jotia/shared';
import { Button, Dialog, Field, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { fieldErrorMessage } from '../../lib/errors';
import { banRequest } from '../admin/admin-api';
import { adminErrorMessage } from '../admin/admin-errors';
import { handleReportRequest, removeListingRequest } from './moderation-api';

// The moderation dialogs. Each one is only mounted while open (see <Dialog>), so its form always
// starts from the current data. A 403 means "your role is too low" (rank rule): translated.

interface DialogProps {
  open: boolean;
  onClose: () => void;
}

// One text box + a confirm button: the shape shared by the four dialogs.
// `required`: the text must not be empty (reasons); notes are optional.
function TextForm(props: {
  required: boolean;
  defaultValue: string;
  label: string;
  hint: string;
  text: string;
  confirm: string;
  danger?: boolean;
  pending: boolean;
  onSubmit: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const schema = z.strictObject({
    value: props.required
      ? z.string().trim().min(1, 'REQUIRED').max(REPORT_COMMENT_MAX)
      : z.string().trim().max(REPORT_COMMENT_MAX),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ value: string }>({
    resolver: zodResolver(schema),
    defaultValues: { value: props.defaultValue },
  });
  return (
    <form
      onSubmit={(event) => void handleSubmit((values) => props.onSubmit(values.value))(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="text-text">{props.text}</p>
      <Field
        label={props.label}
        hint={props.hint}
        error={fieldErrorMessage(t, errors.value?.message)}
        optional={!props.required}
      >
        {(input) => (
          <Textarea rows={3} maxLength={REPORT_COMMENT_MAX} {...input} {...register('value')} />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={props.onClose}>
          {t('admin.cancel')}
        </Button>
        <Button type="submit" variant={props.danger ? 'danger' : 'primary'} loading={props.pending}>
          {props.confirm}
        </Button>
      </div>
    </form>
  );
}

// A staff request + toast + refresh of everything that may show the change.
function useModerationAction<Variables>(
  request: (variables: Variables) => Promise<unknown>,
  successKey: string,
  onDone: () => void,
) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: async () => {
      toast.success(t(successKey));
      await queryClient.invalidateQueries();
      onDone();
    },
    onError: (error) => toast.error(adminErrorMessage(t, error)),
  });
}

// ---------- remove a listing (any state): a reason is required ----------

export function RemoveListingDialog({
  listingId,
  reportId,
  defaultReason,
  open,
  onClose,
}: DialogProps & { listingId: string; reportId?: string; defaultReason: string }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('moderation.remove.title')}>
      <RemoveForm
        listingId={listingId}
        reportId={reportId}
        defaultReason={defaultReason}
        onClose={onClose}
      />
    </Dialog>
  );
}

function RemoveForm(props: {
  listingId: string;
  reportId?: string;
  defaultReason: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const remove = useModerationAction(
    (reason: string) =>
      removeListingRequest({ listingId: props.listingId, reason, reportId: props.reportId }),
    'moderation.remove.done',
    props.onClose,
  );
  return (
    <TextForm
      required
      defaultValue={props.defaultReason}
      label={t('moderation.remove.reason')}
      hint={t('moderation.remove.reasonHint')}
      text={t('moderation.remove.text')}
      confirm={t('moderation.remove.confirm')}
      danger
      pending={remove.isPending}
      onSubmit={(reason) => remove.mutate(reason)}
      onClose={props.onClose}
    />
  );
}

// ---------- ban the reported user (F11's endpoint) ----------

export function BanUserDialog({
  userId,
  username,
  open,
  onClose,
}: DialogProps & { userId: string; username: string }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('admin.ban.title', { name: username })}>
      <BanForm userId={userId} onClose={onClose} />
    </Dialog>
  );
}

function BanForm({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const ban = useModerationAction(
    (reason: string) => banRequest(userId, reason),
    'admin.ban.done',
    onClose,
  );
  return (
    <TextForm
      required
      defaultValue=""
      label={t('admin.ban.reason')}
      hint={t('admin.ban.reasonHint')}
      text={t('admin.ban.text')}
      confirm={t('admin.ban.confirm')}
      danger
      pending={ban.isPending}
      onSubmit={(reason) => ban.mutate(reason)}
      onClose={onClose}
    />
  );
}

// ---------- resolve / dismiss: an optional note ----------

export function HandleReportDialog({
  reportId,
  action,
  open,
  onClose,
}: DialogProps & { reportId: string; action: 'resolve' | 'dismiss' }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t(`moderation.${action}.title`)}>
      <HandleForm reportId={reportId} action={action} onClose={onClose} />
    </Dialog>
  );
}

function HandleForm(props: {
  reportId: string;
  action: 'resolve' | 'dismiss';
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const handle = useModerationAction(
    (note: string) =>
      handleReportRequest({ id: props.reportId, action: props.action, note: note || undefined }),
    `moderation.${props.action}.done`,
    props.onClose,
  );
  return (
    <TextForm
      required={false}
      defaultValue=""
      label={t('moderation.note')}
      hint={t('moderation.noteHint')}
      text={t(`moderation.${props.action}.text`)}
      confirm={t(`moderation.${props.action}.confirm`)}
      pending={handle.isPending}
      onSubmit={(note) => handle.mutate(note)}
      onClose={props.onClose}
    />
  );
}
