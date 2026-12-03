// Normalizes text for search, used when a listing is SAVED and when a search is TYPED,
// so "Téléphone", "telephone" and "TELEPHONE" all match. Design §3.
//
// 1. lowercase
// 2. NFD splits a letter from its accent/mark ("é" → "e" + "´", "أ" → "ا" + hamza),
//    then we drop every combining mark: French accents AND Arabic tashkeel (short vowels) go away,
//    and أ / إ / آ all become ا.
// 3. ة (taa marbuta) → ه, tatweel (ـ, decorative stretching) removed.
// 4. spaces collapsed.
export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ة/g, 'ه')
    .replace(/ـ/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
