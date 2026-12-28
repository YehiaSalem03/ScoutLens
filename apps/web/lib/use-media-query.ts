import { useCallback, useSyncExternalStore } from 'react';

const supported = (): boolean => typeof window !== 'undefined' && !!window.matchMedia;

/** The answer right now, for effects and handlers; false where it cannot be asked. */
export const matchesMedia = (query: string): boolean =>
  supported() && window.matchMedia(query).matches;

/** Whether a media query matches, following changes. `onServer` also answers during hydration. */
export function useMediaQuery(query: string, onServer = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!supported()) return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchesMedia(query),
    () => onServer,
  );
}
