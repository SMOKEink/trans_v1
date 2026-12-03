import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const sizes = { sm: 'size-8', md: 'size-10', lg: 'size-16', xl: 'size-24' };
export const DEFAULT_AVATAR = '/default-avatar.svg';

// Round picture of a user. No picture (or a broken one) → our default SVG avatar.
// `name` feeds the alt text: "Avatar of kenza".
export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string | null;
  name: string;
  size?: keyof typeof sizes;
}) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  return (
    <img
      src={src && !broken ? src : DEFAULT_AVATAR}
      alt={t('ui.avatarOf', { name })}
      onError={() => setBroken(true)}
      loading="lazy"
      className={`${sizes[size]} shrink-0 rounded-full bg-green-50 object-cover`}
    />
  );
}
