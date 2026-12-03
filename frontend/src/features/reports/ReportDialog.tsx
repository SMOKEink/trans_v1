import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { Flag } from 'lucide-react';
import { REPORT_COMMENT_MAX, REPORT_REASONS, z } from '@jotia/shared';
import { Button, Dialog, Field, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { createReportRequest } from './reports-api';

// What is reported: exactly one of the two (same rule as the server and the database).
export type ReportTarget = { listingId: string } | { targetUserId: string };

// The form only holds the reason and the comment (the target comes from the page).
const formSchema = z
  .strictObject({
    reason: z.enum(REPORT_REASONS),
    comment: z.string().trim().max(REPORT_COMMENT_MAX),
  })
  .refine((value) => value.reason !== 'OTHER' || value.comment !== '', {
    message: 'REQUIRED',
    path: ['comment'],
  });
type FormValues = z.infer<typeof formSchema>;

// "Report" button (flag icon) + its dialog. The pages show it to logged-in visitors who are not
// the owner; the server checks everything again.
export function ReportButton({ target }: { target: ReportTarget }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const isListing = 'listingId' in target;
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Flag aria-hidden="true" className="size-4" />
        {t(isListing ? 'reports.buttonListing' : 'reports.buttonUser')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t(isListing ? 'reports.titleListing' : 'reports.titleUser')}
      >
        <ReportForm target={target} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function ReportForm({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { reason: 'SCAM', comment: '' },
  });
  const send = useMutation({
    mutationFn: (values: FormValues) =>
      createReportRequest({
        ...target,
        reason: values.reason,
        comment: values.comment || undefined,
      }),
    onSuccess: () => {
      toast.success(t('reports.sent'));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });
  const comment = useWatch({ control, name: 'comment' });
  const reason = useWatch({ control, name: 'reason' });

  return (
    <form
      onSubmit={(event) => void handleSubmit((values) => send.mutate(values))(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">{t('reports.reason')}</legend>
        {REPORT_REASONS.map((value) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-line p-3 has-[:checked]:border-green-700"
          >
            <input type="radio" value={value} className="mt-1 size-4" {...register('reason')} />
            <span className="flex flex-col">
              <span className="font-medium text-ink">{t(`reports.reasons.${value}`)}</span>
              <span className="text-sm text-text">{t(`reports.reasonHints.${value}`)}</span>
            </span>
          </label>
        ))}
        {reason === 'FORBIDDEN_ITEM' ? (
          <Link
            to="/terms"
            target="_blank"
            className="text-sm font-medium text-green-700 underline"
          >
            {t('reports.termsLink')}
          </Link>
        ) : null}
      </fieldset>
      <Field
        label={t('reports.comment')}
        hint={t('reports.commentHint', { count: comment.length, max: REPORT_COMMENT_MAX })}
        error={fieldErrorMessage(t, errors.comment?.message)}
        optional={reason !== 'OTHER'}
      >
        {(input) => (
          <Textarea rows={4} maxLength={REPORT_COMMENT_MAX} {...input} {...register('comment')} />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('reports.cancel')}
        </Button>
        <Button type="submit" loading={send.isPending}>
          {t('reports.submit')}
        </Button>
      </div>
    </form>
  );
}
