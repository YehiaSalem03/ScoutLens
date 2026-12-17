import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(QUERY).matches;
}

/**
 * True when the visitor asked the OS for reduced motion. For the few custom loops and counters
 * that Motion's own `reducedMotion="user"` setting cannot reach.
 *
 * Built on the media query directly rather than Motion's `useReducedMotion`: that one reads the
 * setting once and its first client render can differ from the server's, which is a hydration
 * mismatch for anything that renders differently. This one answers `false` on the server and
 * during hydration, then follows the setting, including live changes.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
