import { useEffect, useState } from 'react';

const QUERY = '(min-width: 768px)'; // Tailwind's `md`

// true on a wide screen (filters shown in a side column), false on a phone (filters in a dialog).
// Without matchMedia (tests) we assume a wide screen.
export function useIsDesktop(): boolean {
  const supported = typeof window.matchMedia === 'function';
  const [matches, setMatches] = useState(() =>
    supported ? window.matchMedia(QUERY).matches : true,
  );
  useEffect(() => {
    if (!supported) return;
    const media = window.matchMedia(QUERY);
    const onChange = () => setMatches(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [supported]);
  return matches;
}
