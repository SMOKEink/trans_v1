import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../lib/format';
import { usePageTitle } from '../lib/use-page-title';

// Date of the last change of the legal texts. Update it whenever the text in the i18n files changes.
export const LEGAL_UPDATED = '2026-12-01';

interface Section {
  title: string;
  body: string[];
  items?: string[];
}

// Long-form page for the Privacy policy and the Terms of service. The text lives in the i18n
// files (legal.<kind>.*) as: title, intro, sections: [{ title, body: [...], items: [...] }].
export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t, i18n } = useTranslation();
  const title = t(`legal.${kind}.title`);
  usePageTitle(title);
  const sections = t(`legal.${kind}.sections`, { returnObjects: true }) as Section[];
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-text">
        {t('legal.updatedOn', { date: formatDate(LEGAL_UPDATED, i18n.language) })}
      </p>
      <p className="mt-6 text-lg text-ink">{t(`legal.${kind}.intro`)}</p>
      {sections.map((section, index) => (
        <section key={index} id={`section-${index + 1}`} className="mt-8 scroll-mt-24">
          <h2 className="text-xl font-semibold text-green-700">
            {index + 1}. {section.title}
          </h2>
          {section.body.map((paragraph, i) => (
            <p key={i} className="mt-3 leading-relaxed text-ink">
              {paragraph}
            </p>
          ))}
          {section.items && section.items.length > 0 && (
            <ul className="mt-3 list-disc space-y-2 ps-6 leading-relaxed text-ink">
              {section.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {/* Terms: the forbidden items list points to the reports / moderation section. */}
          {kind === 'terms' && index === 2 && (
            <p className="mt-3">
              <a href="#section-4" className="font-medium text-green-700 underline">
                {sections[3].title}
              </a>
            </p>
          )}
        </section>
      ))}
      <p className="mt-10">
        <Link to="/" className="font-medium text-green-700 underline">
          {t('legal.backHome')}
        </Link>
      </p>
    </article>
  );
}
