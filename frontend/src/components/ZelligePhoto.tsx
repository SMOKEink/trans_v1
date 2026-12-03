import { zelligePhotos, type ZelligeName } from '../assets/zellige/photos';

// A real zellige photograph used as DECORATION (design 06-lovable-design §4):
//  - alt="" + aria-hidden: screen readers skip it;
//  - srcSet + sizes: the browser downloads the smallest file that is sharp enough;
//  - lazy by default; only the home hero passes `priority` (eager + fetchpriority="high");
//  - object-cover fills its box; it is never mirrored in Arabic (a photo has no direction).
// Never put text directly on it: a solid or gradient layer must sit between the photo and text.
interface ZelligePhotoProps {
  name: ZelligeName;
  /** Rendered width, for the browser to pick a file, e.g. "100vw" or "(min-width: 1024px) 50vw, 100vw". */
  sizes?: string;
  priority?: boolean;
  className?: string;
}

export function ZelligePhoto({
  name,
  sizes = '100vw',
  priority = false,
  className = '',
}: ZelligePhotoProps) {
  const photo = zelligePhotos[name];
  return (
    <img
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={sizes}
      alt=""
      aria-hidden="true"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      className={`object-cover select-none ${className}`}
    />
  );
}

// A zellige photo in a framed box (thin border, tight corners), next to a message (404 and
// empty states).
export function ZelligeFrame({
  name = 'detail',
  className = '',
}: {
  name?: ZelligeName;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`overflow-hidden rounded-md border border-line ${className}`}
    >
      <ZelligePhoto name={name} sizes="320px" className="size-full" />
    </div>
  );
}
