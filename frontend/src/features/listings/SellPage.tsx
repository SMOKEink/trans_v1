import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CreateListingInput, ListingDetailDto } from '@jotia/shared';
import { Button, Card } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { usePageTitle } from '../../lib/use-page-title';
import { ListingForm } from './ListingForm';
import { PhotoManager } from './PhotoManager';
import { RequireLogin } from './RequireLogin';
import { createListingRequest } from './listings-api';

// /sell — step 1: the form. Step 2 (after the listing exists): up to 5 photos, then the listing page.
export default function SellPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.sell'));
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<ListingDetailDto | null>(null);

  async function onSubmit(values: CreateListingInput) {
    const listing = await createListingRequest(values);
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
    toast.success(t('listings.sell.created'));
    setCreated(listing);
  }

  return (
    <RequireLogin>
      {() => (
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <h1 className="text-3xl font-bold">{t('pages.sell')}</h1>
          {created ? (
            <Card className="flex flex-col gap-5 p-6 sm:p-8">
              <p className="text-text">{t('listings.sell.photosLead')}</p>
              <PhotoManager listingId={created.id} initialPhotos={[]} />
              <div>
                <Button onClick={() => void navigate(`/listings/${created.id}`)}>
                  {t('listings.sell.finish')}
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="flex flex-col gap-5 p-6 sm:p-8">
              <p className="text-text">{t('listings.sell.lead')}</p>
              <ListingForm submitLabel={t('listings.sell.submit')} onSubmit={onSubmit} />
            </Card>
          )}
        </div>
      )}
    </RequireLogin>
  );
}
