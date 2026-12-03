import { useTranslation } from 'react-i18next';

// The jotia wordmark (design 06-lovable-design §3): "JOTIA" in the display serif (Fraunces), bold,
// zellige green, followed by the Arabic name جوطية in grey — the brand is bilingual in every
// language. No picture: the word IS the logo. `tone="light"` is for dark backgrounds.
// The name is written "jotia" in the translations and shown in capitals by CSS (`uppercase`),
// so screen readers still read the word, not letters.
export function Logo({
  tone = 'dark',
  showArabic = true,
}: {
  tone?: 'dark' | 'light';
  showArabic?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-baseline gap-2">
      <span
        className={`font-display text-2xl leading-none font-bold uppercase ${tone === 'light' ? 'text-white' : 'text-green-700'}`}
      >
        {t('app.name')}
      </span>
      {showArabic && (
        <span
          lang="ar"
          dir="rtl"
          className={`hidden text-sm font-medium sm:inline ${tone === 'light' ? 'text-white' : 'text-muted'}`}
        >
          {t('app.nameArabic')}
        </span>
      )}
    </span>
  );
}
