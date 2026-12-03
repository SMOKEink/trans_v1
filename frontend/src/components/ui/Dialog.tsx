import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

// Modal built on the native <dialog>: the browser already handles the dark backdrop, keeps focus
// inside, brings focus back to the button that opened it, and closes on Escape. We only connect
// it to React state (`open` / `onClose`) and add a title + close button.
interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string; // always required: it names the dialog for screen readers
  children: ReactNode;
}

export function Dialog({ open, onClose, title, children }: DialogProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape fires "cancel": we let React state decide (the effect above closes it).
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dark backdrop targets the <dialog> itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-md border border-line bg-white p-0 text-text shadow-[var(--shadow-float)] backdrop:bg-ink/50"
    >
      {open && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="rounded-md p-1 text-text hover:bg-surface"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className="mt-4">{children}</div>
        </div>
      )}
    </dialog>
  );
}
