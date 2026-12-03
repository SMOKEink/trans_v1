import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ListingDetailDto } from '@jotia/shared';
import { Button, ButtonLink, Dialog } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage } from '../../lib/errors';
import { MarkSoldDialog } from './MarkSoldDialog';
import {
  listingKey,
  makeAvailableRequest,
  removeListingRequest,
  reserveRequest,
  sellRequest,
} from './listings-api';

// What the seller can do with their listing. Only AVAILABLE / RESERVED listings have actions:
// SOLD and REMOVED are final (the page shows them read-only). The server enforces all of it.
export function OwnerActions({ listing }: { listing: ListingDetailDto }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [soldOpen, setSoldOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);

  if (listing.status !== 'AVAILABLE' && listing.status !== 'RESERVED') return null;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: listingKey(listing.id) });
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
  };

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      refresh();
    } catch (error) {
      toast.error(errorMessage(t, error));
      refresh(); // the state may have changed meanwhile: show the real one
    } finally {
      setBusy(false);
    }
  }

  async function confirmSold(buyerId: string | null) {
    await sellRequest(listing.id, buyerId); // errors are shown inside the dialog
    toast.success(t('listings.owner.soldDone'));
    setSoldOpen(false);
    refresh();
  }

  async function confirmRemove() {
    setBusy(true);
    try {
      await removeListingRequest(listing.id);
      toast.success(t('listings.owner.removedDone'));
      setRemoveOpen(false);
      refresh();
      void navigate('/me/listings');
    } catch (error) {
      toast.error(errorMessage(t, error));
      setRemoveOpen(false);
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="owner-actions" className="flex flex-col gap-3">
      <h2 id="owner-actions" className="text-lg font-semibold">
        {t('listings.owner.title')}
      </h2>
      <div className="flex flex-wrap gap-2">
        <ButtonLink to={`/listings/${listing.id}/edit`} variant="secondary">
          {t('listings.owner.edit')}
        </ButtonLink>
        {listing.status === 'AVAILABLE' ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => run(() => reserveRequest(listing.id), t('listings.owner.reservedDone'))}
          >
            {t('listings.owner.reserve')}
          </Button>
        ) : (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              run(() => makeAvailableRequest(listing.id), t('listings.owner.availableDone'))
            }
          >
            {t('listings.owner.makeAvailable')}
          </Button>
        )}
        <Button disabled={busy} onClick={() => setSoldOpen(true)}>
          {t('listings.owner.markSold')}
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => setRemoveOpen(true)}>
          {t('listings.owner.remove')}
        </Button>
      </div>

      <MarkSoldDialog
        listingId={listing.id}
        open={soldOpen}
        onClose={() => setSoldOpen(false)}
        onConfirm={confirmSold}
      />
      <Dialog
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        title={t('listings.remove.title')}
      >
        <div className="flex flex-col gap-4">
          <p className="text-text">{t('listings.remove.text')}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoveOpen(false)}>
              {t('listings.cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void confirmRemove()}>
              {t('listings.remove.confirm')}
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
