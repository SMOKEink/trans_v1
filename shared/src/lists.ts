// Fixed lists stored as KEYS (the frontend translates them). Design A5.
// Changing a list = edit it here + add a migration/seed run + add the translations.

export const CATEGORY_KEYS = [
  'phones',
  'computers',
  'electronics',
  'gaming',
  'appliances',
  'furniture',
  'clothing',
  'kids',
  'sports',
  'books',
  'vehicles',
  'tools',
  'collectibles',
  'other',
] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const CITY_KEYS = [
  'agadir',
  'al_hoceima',
  'benguerir',
  'beni_mellal',
  'berkane',
  'berrechid',
  'casablanca',
  'chefchaouen',
  'dakhla',
  'el_jadida',
  'errachidia',
  'essaouira',
  'fes',
  'guelmim',
  'ifrane',
  'inezgane',
  'kenitra',
  'khemisset',
  'khouribga',
  'ksar_el_kebir',
  'laayoune',
  'larache',
  'marrakech',
  'meknes',
  'mohammedia',
  'nador',
  'ouarzazate',
  'oujda',
  'rabat',
  'safi',
  'sale',
  'settat',
  'sidi_kacem',
  'sidi_slimane',
  'tanger',
  'taroudant',
  'taza',
  'temara',
  'tetouan',
  'tiznit',
  'other',
] as const;
export type CityKey = (typeof CITY_KEYS)[number];

export const LISTING_CONDITIONS = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

export const LISTING_STATUSES = ['AVAILABLE', 'RESERVED', 'SOLD', 'REMOVED'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const ROLES = ['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const LANGUAGES = ['EN', 'FR', 'AR'] as const;
export type Language = (typeof LANGUAGES)[number];

export const REPORT_REASONS = ['SCAM', 'FORBIDDEN_ITEM', 'OFFENSIVE', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
