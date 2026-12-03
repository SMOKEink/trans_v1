import type { TFunction } from 'i18next';
import { CITY_KEYS } from '@jotia/shared';

// Formatting helpers: numbers, dates and sorting always follow the current language.
// Locale choices (F15): en-GB (day before month, like fr and ar), fr-FR (space as thousands
// separator), ar-MA (Moroccan month names, Western digits 1, 2, 3 like the rest of the site).
const LOCALES: Record<string, string> = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA' };
export const localeOf = (language: string) => LOCALES[language] ?? 'en-GB';

// User content inserted INSIDE a translated sentence ("Message about «<title>»"): the title may be
// written in the other direction than the sentence. Unicode isolates (FSI … PDI) keep it in one
// piece so the punctuation around it does not jump to the wrong side. Only added when needed
// (Arabic page, or text with Arabic/Hebrew letters), so plain English/French stays plain.
const RTL_LETTERS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
export function isolate(value: string, language: string): string {
  if (!value || (language !== 'ar' && !RTL_LETTERS.test(value))) return value;
  return `\u2068${value}\u2069`;
}

// 1234567 → "1,234,567" / "1 234 567" / "1.234.567".
export function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(localeOf(language)).format(value);
}

// 1 258 291 bytes → "1.2 MB" / "1,2 Mo" / "1.2 ميغابايت"; small files in KB.
export function formatFileSize(bytes: number, language: string): string {
  const big = bytes >= 1024 * 1024;
  return new Intl.NumberFormat(localeOf(language), {
    style: 'unit',
    unit: big ? 'megabyte' : 'kilobyte',
    unitDisplay: 'short',
    maximumFractionDigits: big ? 1 : 0,
  }).format(big ? bytes / 1024 / 1024 : Math.max(1, Math.round(bytes / 1024)));
}

// Prices are whole numbers of MAD (design: "Money integers"). 1500 → "MAD 1,500" / "1 500 MAD".
export function formatPrice(amount: number, language: string): string {
  return new Intl.NumberFormat(localeOf(language), {
    style: 'currency',
    currency: 'MAD',
    maximumFractionDigits: 0,
  }).format(amount);
}

// "3 hours ago" / "il y a 3 heures" / "قبل 3 ساعات".
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

export function timeAgo(date: string | Date, language: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(date).getTime() - now.getTime()) / 1000); // negative = past
  const formatter = new Intl.RelativeTimeFormat(localeOf(language), { numeric: 'auto' });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.trunc(seconds / size), unit);
  }
  return formatter.format(0, 'second'); // "now" / "maintenant" / "الآن"
}

// "1 December 2026" in the current language (legal pages, profiles…).
export function formatDate(date: string | Date, language: string): string {
  return new Intl.DateTimeFormat(localeOf(language), { dateStyle: 'long' }).format(new Date(date));
}

// "1 Dec 2026" (lists, tables).
export function formatDay(date: string | Date, language: string): string {
  return new Intl.DateTimeFormat(localeOf(language), { dateStyle: 'medium' }).format(
    new Date(date),
  );
}

// "1 Dec 2026, 14:05" (sessions, audit log).
export function formatDateTime(date: string | Date, language: string): string {
  return new Intl.DateTimeFormat(localeOf(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date));
}

// "14:05" for today, "1 Dec, 14:05" for other days (chat bubbles).
export function formatMessageTime(date: string | Date, language: string, now = new Date()): string {
  const value = new Date(date);
  const sameDay = value.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(
    localeOf(language),
    sameDay
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
  ).format(value);
}

// Cities sorted alphabetically IN THE CURRENT LANGUAGE (Arabic order differs from Latin order).
// "Other" always goes last. Used by the sell form and the search filters.
export function sortedCities(t: TFunction, language: string): { key: string; label: string }[] {
  const collator = new Intl.Collator(localeOf(language));
  const label = (key: string) => ({ key, label: t(`cities.${key}`) });
  const sorted = CITY_KEYS.filter((key) => key !== 'other')
    .map(label)
    .sort((a, b) => collator.compare(a.label, b.label));
  return [...sorted, label('other')];
}

// 4 → "4.0" / "4,0" / "4.0": a fixed number of decimals (ratings show one).
export function formatDecimal(value: number, language: string, digits = 1): string {
  return new Intl.NumberFormat(localeOf(language), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}
