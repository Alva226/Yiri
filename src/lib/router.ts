import { useEffect, useState } from 'react';

/** Routeur minimal par #ancre : fonctionne sur n'importe quel hébergement statique. */
export function useRoute(): string[] {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const path = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  return path.split('/').filter(Boolean);
}

export function go(path: string): void {
  window.location.hash = path.startsWith('/') ? path : `/${path}`;
}

export function back(fallback = '/'): void {
  if (window.history.length > 1) window.history.back();
  else go(fallback);
}
