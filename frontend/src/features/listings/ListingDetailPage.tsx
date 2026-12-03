import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Clock, Heart, MapPin, MessageCircle, Tag } from 'lucide-react';
import { ROLES, type CurrentUserDto, type ListingDetailDto } from '@jotia/shared';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  ConditionBadge,
  PriceTag,
  StatusBadge,
  PageSkeleton,
} from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { ApiError } from '../../lib/api';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { formatDate, timeAgo } from '../../lib/format';
import { usePageTitle } from '../../lib/use-page-title';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { RateSeller } from '../ratings/RateSeller';
import { RemoveListingDialog } from '../moderation/ModerationDialogs';
import { ReportButton } from '../reports/ReportDialog';
import { OwnerActions } from './OwnerActions';
import { PhotoGallery } from './PhotoGallery';
import { fetchListing, listingKey, setFavoriteRequest } from './listings-api';

// /listings/:id — what a visitor (even a guest) sees; the owner also gets their actions and still
// sees the listing once it is SOLD or REMOVED. For anybody else those two states are a 404.
export default function ListingDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { data: viewer } = useCurrentUser();
  const { data: listing, error } = useQuery({
    queryKey: listingKey(id),
    queryFn: () => fetchListing(id),
    retry: false,
  });
  usePageTitle(listing?.title ?? t('pages.listing'));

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
  if (!listing || viewer === undefined) {
    return <PageSkeleton />;
  }
  return <ListingDetail listing={listing} viewer={viewer} />;
}

// The page itself (exported for tests).
export function ListingDetail({
  listing,
  viewer,
}: {
  listing: ListingDetailDto;
  viewer: CurrentUserDto | null;
}) {
  const { t, i18n } = useTranslation();
  const open = listing.status === 'AVAILABLE' || listing.status === 'RESERVED';
  const contactTarget = `/messages?listing=${listing.id}`;
  return (
    // Phones: photos, price card, description (DOM order). Wide screens: the description moves under
    // the photos (col-start-1) and the price card spans both rows on the end side, sticky.
    <div className="mx-auto grid max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8">
      <div className="min-w-0">
        <PhotoGallery photos={listing.photos} title={listing.title} />
      </div>

      <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-24 lg:row-span-2">
        {!open && listing.isOwner && (
          <p role="status" className="rounded-md bg-surface px-4 py-3 text-text">
            {t(`listings.detail.ownerOnly.${listing.status}`)}
          </p>
        )}
        <Card className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <ConditionBadge condition={listing.condition} />
              <StatusBadge status={listing.status} />
            </div>
            <h1 dir="auto" className="text-2xl leading-snug break-words text-ink">
              {listing.title}
            </h1>
            <PriceTag amount={listing.price} negotiable={listing.negotiable} size="lg" />
            <ul className="flex flex-wrap gap-2 text-sm text-text">
              <li className="inline-flex items-center gap-1.5 rounded-md bg-surface/70 px-3 py-1">
                <MapPin aria-hidden="true" className="size-4 text-green-700" />
                {t(`cities.${listing.cityKey}`)}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-md bg-surface/70 px-3 py-1">
                <Tag aria-hidden="true" className="size-4 text-green-700" />
                {t(`categories.${listing.categoryKey}`)}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-md bg-surface/70 px-3 py-1">
                <Clock aria-hidden="true" className="size-4 text-muted" />
                {timeAgo(listing.createdAt, i18n.language)}
              </li>
            </ul>
          </div>

          {listing.isOwner ? (
            <OwnerActions listing={listing} />
          ) : (
            open && (
              <div className="flex flex-wrap gap-2">
                <ButtonLink
                  to={viewer ? contactTarget : `/login?next=${encodeURIComponent(contactTarget)}`}
                  size="lg"
                  className="flex-1"
                >
                  <MessageCircle aria-hidden="true" className="size-5" />
                  {t('listings.detail.contact')}
                </ButtonLink>
                <FavoriteButton listing={listing} loggedIn={viewer !== null} />
              </div>
            )
          )}

          {/* Only the recorded buyer of a sold listing gets one of the two (server: canRate / myRating). */}
          <RateSeller listing={listing} />
        </Card>

        <Card className="flex items-center gap-4">
          <Avatar src={listing.seller.avatarUrl} name={listing.seller.username} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">
              {t('listings.detail.seller')}
            </p>
            <Link
              to={`/u/${listing.seller.username}`}
              className="text-lg font-semibold break-words text-green-700 underline decoration-green-50 underline-offset-4 hover:decoration-green-700"
            >
              {listing.seller.username}
            </Link>
            <p className="text-sm text-muted">
              {t('profile.memberSince', {
                date: formatDate(listing.seller.memberSince, i18n.language),
              })}
            </p>
          </div>
        </Card>

        {viewer && !listing.isOwner ? (
          <ListingReportActions listing={listing} viewer={viewer} />
        ) : null}
      </div>

      <Card className="min-w-0 lg:col-start-1">
        <section aria-labelledby="listing-description" className="flex flex-col gap-2">
          <h2 id="listing-description" className="text-lg font-semibold">
            {t('listings.detail.description')}
          </h2>
          {/* User content: shown as typed (not translated); React escapes it, line breaks kept. */}
          <p dir="auto" className="leading-relaxed whitespace-pre-line break-words text-text">
            {listing.description}
          </p>
        </section>
      </Card>
    </div>
  );
}

// F14: "Report" for every logged-in visitor who is not the owner; moderators and above also get
// "Remove (moderator)". The server applies the rank rule (a 403 is shown as "role too low").
function ListingReportActions({
  listing,
  viewer,
}: {
  listing: ListingDetailDto;
  viewer: CurrentUserDto;
}) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState(false);
  const isStaff = ROLES.indexOf(viewer.role) >= ROLES.indexOf('MODERATOR');
  return (
    <div className="flex flex-wrap gap-2">
      <ReportButton target={{ listingId: listing.id }} />
      {isStaff ? (
        <>
          <Button variant="danger" size="sm" onClick={() => setRemoving(true)}>
            {t('moderation.remove.button')}
          </Button>
          <RemoveListingDialog
            listingId={listing.id}
            defaultReason=""
            open={removing}
            onClose={() => setRemoving(false)}
          />
        </>
      ) : null}
    </div>
  );
}

function FavoriteButton({ listing, loggedIn }: { listing: ListingDetailDto; loggedIn: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  if (!loggedIn) {
    return (
      <ButtonLink
        to={`/login?next=${encodeURIComponent(`/listings/${listing.id}`)}`}
        variant="secondary"
        size="lg"
      >
        <Heart aria-hidden="true" className="size-5" />
        {t('listings.detail.favoriteAdd')}
      </ButtonLink>
    );
  }

  async function toggle() {
    const wanted = !listing.isFavorite;
    try {
      await setFavoriteRequest(listing.id, wanted);
      toast.success(
        t(wanted ? 'listings.detail.favoriteAdded' : 'listings.detail.favoriteRemoved'),
      );
    } catch (error) {
      toast.error(errorMessage(t, error));
    }
    void queryClient.invalidateQueries({ queryKey: listingKey(listing.id) });
    void queryClient.invalidateQueries({ queryKey: ['listings', 'favorites'] });
  }

  return (
    <Button
      variant="secondary"
      size="lg"
      aria-pressed={listing.isFavorite}
      onClick={() => void toggle()}
    >
      <Heart
        aria-hidden="true"
        className={`size-5 ${listing.isFavorite ? 'fill-green-700' : ''}`}
      />
      {listing.isFavorite ? t('listings.detail.favoriteRemove') : t('listings.detail.favoriteAdd')}
    </Button>
  );
}
