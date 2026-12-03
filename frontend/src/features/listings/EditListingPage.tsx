import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CreateListingInput } from '@jotia/shared';
import { PageSkeleton } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { usePageTitle } from '../../lib/use-page-title';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { ListingForm } from './ListingForm';
import { PhotoManager } from './PhotoManager';
import { RequireLogin } from './RequireLogin';
import { fetchListing, listingKey, updateListingRequest } from './listings-api';

// /listings/:id/edit — the owner changes the listing and its photos (only while AVAILABLE / RESERVED).
export default function EditListingPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.editListing'));
  const { id = '' } = useParams();
  return <RequireLogin>{() => <EditContent id={id} />}</RequireLogin>;
}

function EditContent({ id }: { id: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: listing, error } = useQuery({
    queryKey: listingKey(id),
    queryFn: () => fetchListing(id),
  });

  async function save(values: CreateListingInput) {
    await updateListingRequest(id, values);
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
    void queryClient.invalidateQueries({ queryKey: listingKey(id) });
    toast.success(t('listings.edit.saved'));
    void navigate(`/listings/${id}`);
  }

  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
    return <NotFoundPage />;
  }
  if (error) {
    return (
      <p role="alert" className="py-10 text-center text-danger">
        {errorMessage(t, error)}
      </p>
    );
  }
  if (!listing) {
    return <PageSkeleton />;
  }
  // Someone else's visible listing, or an own listing that is SOLD / REMOVED: nothing to edit.
  if (!listing.isOwner || !['AVAILABLE', 'RESERVED'].includes(listing.status)) {
    return <NotFoundPage />;
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <h1 className="text-3xl font-bold">{t('pages.editListing')}</h1>
      <ListingForm
        initial={{
          title: listing.title,
          description: listing.description,
          price: listing.price,
          negotiable: listing.negotiable,
          condition: listing.condition,
          categoryKey: listing.categoryKey,
          cityKey: listing.cityKey,
        }}
        submitLabel={t('listings.edit.submit')}
        onSubmit={save}
      />
      <PhotoManager listingId={listing.id} initialPhotos={listing.photos} />
    </div>
  );
}
