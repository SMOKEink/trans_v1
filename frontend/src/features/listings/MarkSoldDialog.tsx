import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Avatar, Button, Dialog } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { fetchBuyerCandidates } from './listings-api';

const OUTSIDE = 'outside';

// "Mark as sold": the seller picks the buyer among the people who chatted about the listing, or
// "sold outside jotia" (no buyer, so no rating later). The server checks the choice again.
interface MarkSoldDialogProps {
  listingId: string;
  open: boolean;
  onClose: () => void;
  onConfirm: (buyerId: string | null) => Promise<void>;
}

export function MarkSoldDialog({ listingId, open, onClose, onConfirm }: MarkSoldDialogProps) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState(OUTSIDE);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, isPending } = useQuery({
    queryKey: ['listing', listingId, 'buyer-candidates'],
    queryFn: () => fetchBuyerCandidates(listingId),
    enabled: open,
  });
  const candidates = data?.items ?? [];

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm(choice === OUTSIDE ? null : choice);
    } catch (error) {
      setProblem(errorMessage(t, error));
    } finally {
      setBusy(false);
    }
  }

  const row = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-surface';
  return (
    <Dialog open={open} onClose={onClose} title={t('listings.sold.title')}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
        className="flex flex-col gap-4"
      >
        <p className="text-text">{t('listings.sold.text')}</p>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t('listings.sold.buyer')}</legend>
          {isPending ? (
            <p className="text-muted">{t('common.loading')}</p>
          ) : (
            candidates.map((buyer) => (
              <label key={buyer.id} className={row}>
                <input
                  type="radio"
                  name="buyer"
                  value={buyer.id}
                  checked={choice === buyer.id}
                  onChange={() => setChoice(buyer.id)}
                  className="size-5 accent-green-700"
                />
                <Avatar src={buyer.avatarUrl} name={buyer.username} size="sm" />
                <span>{buyer.username}</span>
              </label>
            ))
          )}
          {!isPending && candidates.length === 0 && (
            <p className="px-2 text-sm text-muted">{t('listings.sold.noCandidates')}</p>
          )}
          <label className={row}>
            <input
              type="radio"
              name="buyer"
              value={OUTSIDE}
              checked={choice === OUTSIDE}
              onChange={() => setChoice(OUTSIDE)}
              className="size-5 accent-green-700"
            />
            <span>{t('listings.sold.outside')}</span>
          </label>
        </fieldset>
        {problem && <Alert role="alert">{problem}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('listings.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {t('listings.sold.confirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
