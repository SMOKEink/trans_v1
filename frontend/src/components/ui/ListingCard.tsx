import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Camera, MapPin } from 'lucide-react';
import type { ListingCondition, ListingStatus } from '@jotia/shared';
import { timeAgo } from '../../lib/format';
import { ConditionBadge, StatusBadge } from './Badge';
import { PriceTag } from './PriceTag';

export const DEFAULT_LISTING_IMAGE = '/default-listing.svg';

// What a card needs. The listings feature maps its API data to this plain object.
export interface ListingCardData {
  id: string;
  title: string;
  price: number; // whole MAD
  negotiable: boolean;
  condition: ListingCondition;
  status: ListingStatus;
  cityKey: string;
  thumbUrl: string | null; // null → grey placeholder
  createdAt: string; // ISO date
}

// Marketplace card (design 06 §3): a white box with a thin border and tight corners — no shadow;
// on hover the border turns green and the photo zooms a little (off with "reduce motion").
// Photo 4:3 with the condition at its bottom-start corner (status at the top-end corner when the
// listing is not available), then the price first (what buyers scan for), the title, and
// "city · time" in grey.
// The WHOLE card is one link (one tab stop, no nested buttons). The photo has a fixed ratio so the
// grid never jumps while images load.
export function ListingCard({ listing }: { listing: ListingCardData }) {
  const { t, i18n } = useTranslation();
  const [broken, setBroken] = useState(false);
  return (
    <Link
      to={`/listings/${listing.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-md border border-line bg-white transition-colors duration-150 hover:border-green-700/45"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-surface">
        {listing.thumbUrl && !broken ? (
          <img
            src={listing.thumbUrl}
            alt="" // decorative: the title right below names the link
            loading="lazy"
            onError={() => setBroken(true)}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          // No photo (or it failed to load): the quiet green tint with a camera icon.
          <span className="flex size-full items-center justify-center text-green-700/40">
            <Camera aria-hidden="true" className="size-10" strokeWidth={1.5} />
          </span>
        )}
        <span className="absolute start-2.5 bottom-2.5">
          <ConditionBadge condition={listing.condition} />
        </span>
        {listing.status !== 'AVAILABLE' && (
          <span className="absolute end-2.5 top-2.5">
            <StatusBadge status={listing.status} />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <PriceTag amount={listing.price} negotiable={listing.negotiable} />
        <h3
          dir="auto"
          className="mt-1 line-clamp-2 font-sans text-sm leading-snug font-medium text-ink group-hover:text-green-700"
        >
          {listing.title}
        </h3>
        <p className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-muted">
          <span className="inline-flex min-w-0 items-center gap-1">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-green-700/80" />
            <span className="truncate">{t(`cities.${listing.cityKey}`)}</span>
          </span>
          <span className="shrink-0">{timeAgo(listing.createdAt, i18n.language)}</span>
        </p>
      </div>
    </Link>
  );
}
