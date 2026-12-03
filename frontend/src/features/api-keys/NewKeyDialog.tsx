import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Dialog } from '../../components/ui';

// Shows the full key ONCE. The server never returns it again; closing this dialog forgets it.
export function NewKeyDialog({ secret, onClose }: { secret: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const codeRef = useRef<HTMLElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  function selectKey() {
    const node = codeRef.current;
    if (!node) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret ?? '');
      setMessage(t('apiKeys.copied'));
    } catch {
      // Clipboard blocked (no permission, old browser): select the text so Ctrl+C works.
      selectKey();
      setMessage(t('apiKeys.copyFailed'));
    }
  }

  function close() {
    setMessage(null);
    onClose();
  }

  return (
    <Dialog open={secret !== null} onClose={close} title={t('apiKeys.shownTitle')}>
      <Alert tone="warning" role="alert">
        {t('apiKeys.shownWarning')}
      </Alert>
      <p className="mt-4 text-sm font-medium text-ink">{t('apiKeys.keyLabel')}</p>
      <code
        ref={codeRef}
        dir="ltr"
        data-testid="new-api-key"
        className="mt-1 block select-all break-all rounded-md bg-surface px-3 py-2 font-mono text-sm text-ink"
      >
        {secret}
      </code>
      <p role="status" className="mt-2 min-h-6 text-sm text-text">
        {message}
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          {t('apiKeys.copy')}
        </Button>
        <Button onClick={close}>{t('apiKeys.done')}</Button>
      </div>
    </Dialog>
  );
}
