import { useMediaQuery } from './use-media-query';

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
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
