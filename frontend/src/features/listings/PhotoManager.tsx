import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Trash2 } from 'lucide-react';
import { LIMITS, type ListingPhotoDto } from '@jotia/shared';
import { Button } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage } from '../../lib/errors';
import { deletePhotoRequest, listingKey, uploadPhotoRequest } from './listings-api';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface Pending {
  key: number;
  name: string;
  preview: string;
  progress: number;
  error: string | null;
}

let nextKey = 1;

// Photo step of the sell and edit pages: up to 5 photos, uploaded one by one with a progress bar,
// first = cover. The server re-checks everything (real file type, size, 5 photos, owner, state):
// the checks here only give a quicker answer.
export function PhotoManager({
  listingId,
  initialPhotos,
}: {
  listingId: string;
  initialPhotos: ListingPhotoDto[];
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<ListingPhotoDto[]>(initialPhotos);
  const [pending, setPending] = useState<Pending[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const previews = useRef<string[]>([]);

  // Free the temporary preview URLs (memory) when the page closes.
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const refreshListing = () => {
    void queryClient.invalidateQueries({ queryKey: listingKey(listingId) });
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
  };
  const patchPending = (key: number, change: Partial<Pending>) =>
    setPending((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p)));

  const slotsLeft =
    LIMITS.photosPerListing - photos.length - pending.filter((p) => !p.error).length;

  async function uploadOne(file: File) {
    const key = nextKey++;
    const preview = URL.createObjectURL(file);
    previews.current.push(preview);
    setPending((list) => [...list, { key, name: file.name, preview, progress: 0, error: null }]);
    try {
      const photo = await uploadPhotoRequest(listingId, file, (progress) =>
        patchPending(key, { progress }),
      );
      setPhotos((list) => [...list, photo]);
      setPending((list) => list.filter((p) => p.key !== key));
      toast.success(t('listings.photos.added'));
      refreshListing();
    } catch (error) {
      patchPending(key, { error: errorMessage(t, error) });
    }
  }

  async function onFilesChosen(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ''; // choosing the same file again must trigger a new change event
    let room = slotsLeft;
    for (const file of files) {
      if (room <= 0) {
        toast.error(t('errors.PHOTO_LIMIT'));
        break;
      }
      if (!ACCEPTED_TYPES.includes(file.type)) {
        toast.error(t('listings.photos.badType', { name: file.name }));
        continue;
      }
      if (file.size > LIMITS.uploadMaxBytes) {
        toast.error(t('listings.photos.tooLarge', { name: file.name }));
        continue;
      }
      room -= 1;
      await uploadOne(file); // one by one: the server counts the photos one after the other
    }
  }

  async function removePhoto(photo: ListingPhotoDto) {
    setRemoving(photo.id);
    try {
      await deletePhotoRequest(listingId, photo.id);
      setPhotos((list) => list.filter((p) => p.id !== photo.id));
      toast.success(t('listings.photos.removed'));
      refreshListing();
    } catch (error) {
      toast.error(errorMessage(t, error));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section aria-labelledby="photos-title" className="flex flex-col gap-3">
      <h2 id="photos-title" className="text-xl font-semibold">
        {t('listings.photos.title')}
      </h2>
      <p className="text-sm text-muted">
        {t('listings.photos.hint', { max: LIMITS.photosPerListing })}{' '}
        <span>
          {t('listings.photos.count', { count: photos.length, max: LIMITS.photosPerListing })}
        </span>
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {photos.map((photo, index) => (
          <li key={photo.id} className="flex flex-col gap-1">
            <div className="relative aspect-square overflow-hidden rounded-md bg-green-50">
              <img
                src={photo.thumbUrl}
                alt={t('listings.photos.alt', { n: index + 1 })}
                className="size-full object-cover"
              />
              {index === 0 && (
                <span className="absolute start-1 top-1 rounded-md bg-green-700 px-2 py-0.5 text-xs font-semibold text-white">
                  {t('listings.photos.cover')}
                </span>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              loading={removing === photo.id}
              onClick={() => removePhoto(photo)}
              aria-label={t('listings.photos.remove', { n: index + 1 })}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              {t('listings.photos.removeShort')}
            </Button>
          </li>
        ))}
        {pending.map((item) => (
          <li key={item.key} className="flex flex-col gap-1">
            <div className="relative aspect-square overflow-hidden rounded-md bg-green-50">
              <img src={item.preview} alt="" className="size-full object-cover opacity-60" />
            </div>
            {item.error ? (
              <>
                <p role="alert" className="text-sm text-danger">
                  {item.error}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPending((list) => list.filter((p) => p.key !== item.key))}
                >
                  {t('listings.photos.dismiss')}
                </Button>
              </>
            ) : (
              <progress
                value={item.progress}
                max={100}
                aria-label={t('listings.photos.uploading', { name: item.name })}
                className="h-2 w-full overflow-hidden rounded-md accent-green-700"
              />
            )}
          </li>
        ))}
      </ul>
      <div>
        <Button
          variant="secondary"
          disabled={slotsLeft <= 0}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus aria-hidden="true" className="size-5" />
          {slotsLeft <= 0 ? t('listings.photos.full') : t('listings.photos.add')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPTED_TYPES.join(',')}
          onChange={onFilesChosen}
          className="hidden"
          aria-label={t('listings.photos.add')}
        />
      </div>
    </section>
  );
}
