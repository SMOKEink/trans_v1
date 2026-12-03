import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Paperclip, Send } from 'lucide-react';
import { LIMITS } from '@jotia/shared';
import { Button, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import {
  ACCEPTED_TYPES,
  addToCache,
  conversationKey,
  inboxKey,
  sendMessage,
  uploadAttachment,
} from './chat-api';

// The box under the messages: a text area (Enter sends, Shift+Enter = new line), an "attach"
// button (picture or PDF, 5 MB) and the upload progress. Disabled when the conversation is
// read-only (the server refuses anyway: canSendMessage).
export function Composer({
  conversationId,
  canSend,
  onSent,
}: {
  conversationId: string;
  canSend: boolean;
  onSent?: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const afterSend = () => {
    void queryClient.invalidateQueries({ queryKey: inboxKey });
    onSent?.();
  };
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'CANNOT_SEND') {
      // The conversation became read-only meanwhile: show the banner.
      void queryClient.invalidateQueries({ queryKey: conversationKey(conversationId) });
    }
    if ((error as Error).name !== 'AbortError') toast.error(errorMessage(t, error));
  };

  const send = useMutation({
    mutationFn: (body: string) => sendMessage(conversationId, body),
    onSuccess: (message) => {
      addToCache(queryClient, message);
      setText('');
      afterSend();
    },
    onError,
  });

  const trimmed = text.trim();
  const submit = () => {
    if (!canSend || send.isPending || trimmed === '' || text.length > LIMITS.messageMax) return;
    send.mutate(trimmed);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter inserts a line break; Enter while composing (IME) is left alone.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LIMITS.uploadMaxBytes) return void toast.error(t('chat.upload.fileTooBig'));
    if (!ACCEPTED_TYPES.includes(file.type)) return void toast.error(t('chat.upload.fileType'));
    const controller = new AbortController();
    abort.current = controller;
    setUpload({ name: file.name, percent: 0 });
    try {
      const message = await uploadAttachment(conversationId, file, {
        signal: controller.signal,
        onProgress: (percent) => setUpload({ name: file.name, percent }),
      });
      addToCache(queryClient, message);
      afterSend();
    } catch (error) {
      onError(error);
    } finally {
      abort.current = null;
      setUpload(null);
      if (fileInput.current) fileInput.current.value = ''; // the same file can be chosen again
    }
  };

  const tooLong = text.length > LIMITS.messageMax;
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-2 border-t border-line p-3"
    >
      {upload && (
        <div className="flex items-center gap-3 text-sm text-text">
          <div className="min-w-0 flex-1">
            <p className="truncate">
              {t('chat.upload.progress', { name: upload.name, percent: upload.percent })}
            </p>
            <div
              role="progressbar"
              aria-label={t('chat.upload.progress', { name: upload.name, percent: upload.percent })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={upload.percent}
              className="mt-1 h-2 overflow-hidden rounded-full bg-line"
            >
              <div className="h-full bg-green-700" style={{ width: `${upload.percent}%` }} />
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => abort.current?.abort()}>
            {t('chat.upload.cancel')}
          </Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="file-input"
          onChange={(event) => void chooseFile(event.target.files?.[0])}
        />
        <Button
          variant="secondary"
          disabled={!canSend || upload !== null}
          onClick={() => fileInput.current?.click()}
          aria-label={t('chat.composer.attach')}
          title={t('chat.composer.attachHint')}
        >
          <Paperclip aria-hidden="true" className="size-5" />
        </Button>
        <Textarea
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={!canSend}
          aria-label={t('chat.composer.label')}
          aria-invalid={tooLong || undefined}
          placeholder={canSend ? t('chat.composer.placeholder') : t('chat.composer.disabled')}
          className="min-w-0 flex-1 resize-none"
        />
        <Button
          type="submit"
          loading={send.isPending}
          disabled={!canSend || trimmed === '' || tooLong}
          aria-label={t('chat.composer.send')}
        >
          <Send aria-hidden="true" className="size-5 rtl:-scale-x-100" />
        </Button>
      </div>
      <p className={`text-end text-xs ${tooLong ? 'text-danger' : 'text-muted'}`}>
        {t('chat.composer.counter', { count: text.length, max: LIMITS.messageMax })}
      </p>
    </form>
  );
}
