import { useId, useState } from 'react';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Five stars, in reading order: the first star is at the START side, so they mirror by themselves
// in Arabic (flex rows follow the page direction). Filled star = red, empty star = outline.
const STARS = [1, 2, 3, 4, 5] as const;

function StarIcon({ filled, className }: { filled: boolean; className: string }) {
  return (
    <Star
      aria-hidden="true"
      className={`${className} ${filled ? 'fill-green-700 text-green-700' : 'text-muted'}`}
    />
  );
}

// Display only. One accessible name for the whole group ("4 out of 5"); the icons are decoration.
// A fractional value (an average like 4.3) is rounded to whole stars for the picture.
export function StarRating({ value, size = 'md' }: { value: number; size?: 'md' | 'lg' }) {
  const { t } = useTranslation();
  const filled = Math.round(value);
  return (
    <span
      role="img"
      aria-label={t('ratings.outOf', { stars: Math.round(value * 10) / 10 })}
      className="inline-flex items-center gap-0.5"
    >
      {STARS.map((n) => (
        <StarIcon key={n} filled={n <= filled} className={size === 'lg' ? 'size-6' : 'size-4'} />
      ))}
    </span>
  );
}

interface StarRatingInputProps {
  value: number | null; // 1–5, or null while nothing is chosen
  onChange: (stars: number) => void;
  legend: string; // visible label of the group, already translated
  disabled?: boolean;
}

// Input: a native radio group (browser gives the arrow-key behaviour and the group semantics).
// The radio is visually hidden but stays focusable; the star next to it shows focus with a ring.
// Hovering a star previews the value.
export function StarRatingInput({ value, onChange, legend, disabled }: StarRatingInputProps) {
  const { t } = useTranslation();
  const name = useId();
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <fieldset className="flex flex-col gap-1.5" onMouseLeave={() => setHover(null)}>
      <legend className="mb-1 text-sm font-medium text-ink">{legend}</legend>
      <div className="inline-flex items-center gap-1">
        {STARS.map((n) => (
          <label
            key={n}
            onMouseEnter={() => !disabled && setHover(n)}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-700"
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              disabled={disabled}
              onChange={() => onChange(n)}
              className="sr-only"
              aria-label={t('ratings.outOf', { stars: n })}
            />
            <StarIcon filled={n <= shown} className="size-8" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
