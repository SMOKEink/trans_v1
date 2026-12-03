import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ListingPhotoDto } from '@jotia/shared';
import { DEFAULT_LISTING_IMAGE } from '../../components/ui';

// Big photo + a row of thumbnails (real buttons: reachable with Tab, activated with Enter/Space).
// Both boxes have a fixed ratio so the page never jumps while images load; photos are lazy.
export function PhotoGallery({ photos, title }: { photos: ListingPhotoDto[]; title: string }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(0);
  const current = photos[Math.min(selected, photos.length - 1)];

  if (!current) {
    return (
      <div className="aspect-[4/3] overflow-hidden rounded-md bg-green-50">
        <img
          src={DEFAULT_LISTING_IMAGE}
          alt={t('listings.detail.noPhoto')}
          className="size-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/3] overflow-hidden rounded-md bg-green-50">
        <img
          src={current.url}
          alt={t('listings.detail.photoOf', {
            title,
            n: photos.indexOf(current) + 1,
            total: photos.length,
          })}
          loading={photos.indexOf(current) === 0 ? 'eager' : 'lazy'}
          className="size-full object-contain"
        />
      </div>
      {photos.length > 1 && (
        <ul className="grid grid-cols-5 gap-2" aria-label={t('listings.detail.thumbnails')}>
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setSelected(index)}
                aria-label={t('listings.detail.showPhoto', { n: index + 1, total: photos.length })}
                aria-current={photos[selected] === photo ? 'true' : undefined}
                className={`block aspect-square w-full overflow-hidden rounded-md border-2 ${
                  photos[selected] === photo ? 'border-green-700' : 'border-transparent'
                }`}
              >
                <img
                  src={photo.thumbUrl}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
