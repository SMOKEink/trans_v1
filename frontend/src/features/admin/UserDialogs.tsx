import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import {
  BIO_MAX,
  banUserSchema,
  usernameSchema,
  z,
  type AdminUserDetailDto,
  type BanUserInput,
  type Role,
} from '@jotia/shared';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  Field,
  Input,
  Select,
  Textarea,
} from '../../components/ui';
import { fieldErrorMessage } from '../../lib/errors';
import { ApiError } from '../../lib/api';
import { banRequest, deleteRequest, editRequest, roleRequest } from './admin-api';
import { useStaffAction } from './use-staff-action';

// The four staff dialogs of the user page. Each one is only mounted while open (see <Dialog>), so
// its form always starts from the user's current data.
interface DialogProps {
  user: AdminUserDetailDto;
  open: boolean;
  onClose: () => void;
}

// ---------- ban: a reason is required ----------

export function BanDialog({ user, open, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('admin.ban.title', { name: user.username })}>
      <BanForm user={user} onClose={onClose} />
    </Dialog>
  );
}

function BanForm({ user, onClose }: { user: AdminUserDetailDto; onClose: () => void }) {
  const { t } = useTranslation();
  const ban = useStaffAction(
    (reason: string) => banRequest(user.id, reason),
    'admin.ban.done',
    onClose,
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BanUserInput>({
    resolver: zodResolver(banUserSchema),
    defaultValues: { reason: '' },
  });
  return (
    <form
      onSubmit={(event) => void handleSubmit((values) => ban.mutate(values.reason))(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="text-text">{t('admin.ban.text')}</p>
      <Field
        label={t('admin.ban.reason')}
        hint={t('admin.ban.reasonHint')}
        error={fieldErrorMessage(t, errors.reason?.message)}
      >
        {(input) => <Textarea rows={3} maxLength={500} {...input} {...register('reason')} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('admin.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={ban.isPending}>
          {t('admin.ban.confirm')}
        </Button>
      </div>
    </form>
  );
}

// ---------- edit: username, bio, remove the avatar (never email / password / 2FA) ----------

const editFormSchema = z.strictObject({
  username: usernameSchema,
  bio: z.string().trim().max(BIO_MAX),
  removeAvatar: z.boolean(),
});
type EditForm = z.infer<typeof editFormSchema>;

export function EditDialog({ user, open, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('admin.edit.title', { name: user.username })}>
      <EditFormBody user={user} onClose={onClose} />
    </Dialog>
  );
}

function EditFormBody({ user, onClose }: { user: AdminUserDetailDto; onClose: () => void }) {
  const { t } = useTranslation();
  const [nothing, setNothing] = useState(false);
  const edit = useStaffAction(
    (input: Parameters<typeof editRequest>[1]) => editRequest(user.id, input),
    'admin.edit.done',
    onClose,
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<EditForm>({
    resolver: zodResolver(editFormSchema),
    defaultValues: { username: user.username, bio: user.bio, removeAvatar: false },
  });

  const submit = handleSubmit((values) => {
    // Send only what changes (the server refuses an empty request).
    const input: Parameters<typeof editRequest>[1] = {};
    if (values.username !== user.username) input.username = values.username;
    if (values.bio !== user.bio) input.bio = values.bio;
    if (values.removeAvatar) input.removeAvatar = true;
    if (Object.keys(input).length === 0) {
      setNothing(true);
      return;
    }
    setNothing(false);
    edit.mutate(input, {
      onError: (error) => {
        if (error instanceof ApiError && error.fields?.username) {
          setError('username', { message: error.fields.username });
        }
      },
    });
  });

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <p className="text-text">{t('admin.edit.text')}</p>
      <Field
        label={t('admin.edit.username')}
        error={fieldErrorMessage(t, errors.username?.message)}
      >
        {(input) => <Input spellCheck={false} {...input} {...register('username')} />}
      </Field>
      <Field label={t('admin.edit.bio')} error={fieldErrorMessage(t, errors.bio?.message)}>
        {(input) => <Textarea rows={3} {...input} {...register('bio')} />}
      </Field>
      {user.avatarUrl ? (
        <Checkbox label={t('admin.edit.removeAvatar')} {...register('removeAvatar')} />
      ) : null}
      {nothing ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t('validation.AT_LEAST_ONE_FIELD')}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('admin.cancel')}
        </Button>
        <Button type="submit" loading={edit.isPending}>
          {t('admin.edit.save')}
        </Button>
      </div>
    </form>
  );
}

// ---------- role: only the roles the rank rule allows ----------

export function RoleDialog({ user, open, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('admin.role.title', { name: user.username })}>
      <RoleFormBody user={user} onClose={onClose} />
    </Dialog>
  );
}

function RoleFormBody({ user, onClose }: { user: AdminUserDetailDto; onClose: () => void }) {
  const { t } = useTranslation();
  const [role, setRole] = useState<Role>(user.flags.allowedRoles[0] ?? user.role);
  const change = useStaffAction(
    (next: Role) => roleRequest(user.id, next),
    'admin.role.done',
    onClose,
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate(role);
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-text">{t('admin.role.text', { role: t(`admin.roles.${user.role}`) })}</p>
      <Field label={t('admin.role.newRole')}>
        {(input) => (
          <Select {...input} value={role} onChange={(event) => setRole(event.target.value as Role)}>
            {user.flags.allowedRoles.map((allowed) => (
              <option key={allowed} value={allowed}>
                {t(`admin.roles.${allowed}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('admin.cancel')}
        </Button>
        <Button type="submit" loading={change.isPending}>
          {t('admin.role.confirm')}
        </Button>
      </div>
    </form>
  );
}

// ---------- delete (anonymize): type the username to confirm ----------

export function DeleteDialog({ user, open, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t('admin.delete.title', { name: user.username })}>
      <DeleteFormBody user={user} onClose={onClose} />
    </Dialog>
  );
}

function DeleteFormBody({ user, onClose }: { user: AdminUserDetailDto; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const remove = useStaffAction(
    () => deleteRequest(user.id),
    'admin.delete.done',
    () => {
      onClose();
      void navigate('/admin/users');
    },
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (typed.trim().toLowerCase() === user.username) remove.mutate();
      }}
      className="flex flex-col gap-4"
    >
      <Alert>{t('admin.delete.warning')}</Alert>
      <ul className="list-disc ps-5 text-text">
        <li>{t('admin.delete.wiped')}</li>
        <li>{t('admin.delete.removed')}</li>
        <li>{t('admin.delete.kept')}</li>
      </ul>
      <Field label={t('admin.delete.typeToConfirm', { name: user.username })}>
        {(input) => (
          <Input
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            {...input}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('admin.cancel')}
        </Button>
        <Button
          type="submit"
          variant="danger"
          loading={remove.isPending}
          disabled={typed.trim().toLowerCase() !== user.username}
        >
          {t('admin.delete.confirm')}
        </Button>
      </div>
    </form>
  );
}
