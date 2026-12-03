import { useEffect, useRef, useState } from 'react';

export const SEARCH_DEBOUNCE_MS = 300;

// A text box that is linked to one URL parameter.
//  - typing: `value` changes at once (the box feels instant); 300 ms after the LAST keystroke
//    `onCommit(value)` writes it to the URL (one request, not one per letter);
//  - Back/Forward/clear: when the URL changes by itself, the box follows.
// `canCommit(value)` returning false keeps an invalid value in the box without sending it.
export function useDebouncedField(
  urlValue: string,
  onCommit: (value: string) => void,
  canCommit: (value: string) => boolean = () => true,
) {
  const [value, setValue] = useState(urlValue);
  const lastCommitted = useRef(urlValue);
  const commit = useRef(onCommit);
  const allowed = useRef(canCommit);

  useEffect(() => {
    commit.current = onCommit;
    allowed.current = canCommit;
  });

  // The URL changed and it was not us: show it.
  useEffect(() => {
    if (urlValue !== lastCommitted.current) {
      lastCommitted.current = urlValue;
      setValue(urlValue);
    }
  }, [urlValue]);

  useEffect(() => {
    const clean = value.trim();
    if (clean === lastCommitted.current || !allowed.current(clean)) return;
    const timer = setTimeout(() => {
      lastCommitted.current = clean;
      commit.current(clean);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  return [value, setValue] as const;
}
