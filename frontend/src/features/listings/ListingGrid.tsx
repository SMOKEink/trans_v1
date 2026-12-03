import type { ListingCardDto } from '@jotia/shared';
import { LISTING_GRID, ListingCard } from '../../components/ui';

// A grid of ListingCards (my listings, favorites, public profile).
export function ListingGrid({ listings }: { listings: ListingCardDto[] }) {
  return (
    <ul className={LISTING_GRID}>
      {listings.map((listing) => (
        <li key={listing.id}>
          <ListingCard listing={listing} />
        </li>
      ))}
    </ul>
  );
}
