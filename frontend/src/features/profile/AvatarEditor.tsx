import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LIMITS, type CurrentUserDto } from '@jotia/shared';
import { Alert, Avatar, Button } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { CURRENT_USER_KEY } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { removeAvatarRequest, uploadAvatarRequest } from './profile-api';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// The avatar block of "Settings → Profile": current picture, "Change photo" (preview + progress
// bar), "Remove photo". The server checks the real file type again: these client checks are only
// for a quicker, friendlier answer.
export function AvatarEditor({ user }: { user: CurrentUserDto }) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = no upload running
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Free the temporary preview URL (memory) when it is replaced and when the page closes.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const done = (updated: CurrentUserDto) => {
    queryClient.setQueryData(CURRENT_USER_KEY, updated); // the navbar avatar updates at once
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
  };

  async function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // choosing the same file again must trigger a new change event
    if (!file) return;
    setProblem(null);
    if (!ACCEPTED_TYPES.includes(file.type)) return setProblem(t('profile.avatar.badType'));
    if (file.size > LIMITS.uploadMaxBytes) return setProblem(t('profile.avatar.tooLarge'));

    setPreview(URL.createObjectURL(file));
    setProgress(0);
    try {
      done(await uploadAvatarRequest(file, setProgress));
      toast.success(t('profile.avatar.saved'));
    } catch (error) {
      setProblem(errorMessage(t, error));
    } finally {
      setProgress(null);
      setPreview(null);
    }
  }

  async function onRemove() {
    setProblem(null);
    setRemoving(true);
    try {
      done(await removeAvatarRequest());
      toast.success(t('profile.avatar.removed'));
    } catch (error) {
      setProblem(errorMessage(t, error));
    } finally {
      setRemoving(false);
    }
  }

  const uploading = progress !== null;
  return (
    <section aria-labelledby="avatar-title" className="flex flex-col gap-3">
      <h2 id="avatar-title" className="text-xl font-semibold">
        {t('profile.avatar.title')}
      </h2>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar src={preview ?? user.avatarUrl} name={user.username} size="xl" />
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={uploading || removing}
              onClick={() => fileInput.current?.click()}
            >
              {t('profile.avatar.change')}
            </Button>
            {user.avatarUrl && (
              <Button
                variant="ghost"
                size="sm"
                loading={removing}
                disabled={uploading}
                onClick={onRemove}
              >
                {t('profile.avatar.remove')}
              </Button>
            )}
          </div>
          <p className="text-sm text-muted">{t('profile.avatar.hint')}</p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          onChange={onFileChosen}
          className="hidden"
          aria-label={t('profile.avatar.change')}
        />
      </div>
      {uploading && (
        <div className="flex max-w-sm items-center gap-3">
          <progress
            value={progress}
            max={100}
            aria-label={t('profile.avatar.uploading')}
            className="h-2 w-full overflow-hidden rounded-full accent-green-700"
          />
          <span aria-hidden="true" className="w-10 text-sm text-text">
            {progress}%
          </span>
        </div>
      )}
      {problem && <Alert role="alert">{problem}</Alert>}
    </section>
  );
}
