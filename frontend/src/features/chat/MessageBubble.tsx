import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Trash2 } from 'lucide-react';
import type { AttachmentDto, MessageDto } from '@jotia/shared';
import { formatFileSize, formatMessageTime } from '../../lib/format';
import { ConfirmDialog } from './ConfirmDialog';

// One message. My messages sit at the END side (right in English, left in Arabic: logical CSS),
// the other person's at the START side. The text is user content: never translated, line breaks
// kept, and always inserted as TEXT by React (never as HTML).
export function MessageBubble({
  message,
  mine,
  onDeleteFile,
}: {
  message: MessageDto;
  mine: boolean;
  onDeleteFile?: (attachmentId: string) => void;
}) {
  const { i18n } = useTranslation();
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        data-mine={mine}
        className={`flex max-w-[85%] flex-col gap-1 rounded-md px-3 py-2 sm:max-w-[70%] ${
          mine ? 'rounded-ee-sm bg-green-700 text-white' : 'rounded-es-sm bg-surface text-ink'
        }`}
      >
        {message.attachment && (
          <AttachmentView
            attachment={message.attachment}
            mine={mine}
            onDelete={mine ? onDeleteFile : undefined}
          />
        )}
        {message.body && (
          <p dir="auto" className="whitespace-pre-wrap break-words">
            {message.body}
          </p>
        )}
        <time
          dateTime={message.createdAt}
          className={`text-xs ${mine ? 'text-white/85' : 'text-muted'}`}
        >
          {formatMessageTime(message.createdAt, i18n.language)}
        </time>
      </div>
    </li>
  );
}

function AttachmentView({
  attachment,
  mine,
  onDelete,
}: {
  attachment: AttachmentDto;
  mine: boolean;
  onDelete?: ((attachmentId: string) => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const [confirming, setConfirming] = useState(false);

  if (attachment.deleted) {
    return <p className="italic opacity-90">{t('chat.attachment.deletedFile')}</p>;
  }
  return (
    <div className="flex flex-col gap-1">
      {attachment.isImage && attachment.previewUrl ? (
        <a
          href={attachment.url ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('chat.attachment.openImage', { name: attachment.originalName })}
        >
          <img
            src={attachment.previewUrl}
            alt={attachment.originalName}
            loading="lazy"
            className="aspect-[4/3] w-60 max-w-full rounded-md bg-line object-cover"
          />
        </a>
      ) : (
        <a
          href={attachment.url ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('chat.attachment.openPdf', { name: attachment.originalName })}
          className={`flex items-center gap-3 rounded-md px-3 py-2 ${
            mine ? 'bg-green-600 text-white' : 'bg-white text-ink'
          }`}
        >
          <FileText aria-hidden="true" className="size-8 shrink-0" />
          <span className="min-w-0">
            <span className="block break-all font-medium">{attachment.originalName}</span>
            <span className="block text-xs opacity-80">
              {t('chat.attachment.pdf')} · {formatFileSize(attachment.sizeBytes, i18n.language)}
            </span>
          </span>
        </a>
      )}
      {onDelete && (
        <>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-8 items-center gap-1 self-end rounded-md px-1 text-xs underline"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            {t('chat.attachment.delete')}
          </button>
          <ConfirmDialog
            open={confirming}
            title={t('chat.attachment.deleteTitle')}
            text={t('chat.attachment.deleteText')}
            confirmLabel={t('chat.attachment.deleteConfirm')}
            onConfirm={() => onDelete(attachment.id)}
            onClose={() => setConfirming(false)}
          />
        </>
      )}
    </div>
  );
}
