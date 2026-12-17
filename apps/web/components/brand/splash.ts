/**
 * The opening splash contract (docs/redesign/PLAN.md section 5.0). The splash itself is
 * components/brand/Splash.tsx; this module holds what the rest of the app needs without pulling in
 * the animation: the storage key, the finish event, the pre-paint script and `onSplashDone`.
 *
 * `<html>` classes: `splash-skip` (the splash never shows), `splash-running` (it is playing: the
 * header glass is hidden and the word is clipped) and `splash-done` (it has finished).
 */

export const SPLASH_KEY = 'scoutlens-splash';
export const SPLASH_EVENT = 'scoutlens:splash-done';

/** `session`: play once per browser session. `always`: every load, for a demo recording. */
export const SPLASH_MODE: 'session' | 'always' = 'session';

const REDUCED = '(prefers-reduced-motion: reduce)';

/**
 * Runs inline in <head> before first paint and puts `splash-skip` or `splash-running` on <html>.
 * Skip when: the session flag is set (in `session` mode), the visitor asked for reduced motion,
 * the browser is automated (`navigator.webdriver`), or the URL has `?nosplash`. `?splash=1` forces
 * the splash past everything but reduced motion. Mirrors `shouldSkipSplash` below.
 */
export const SPLASH_SCRIPT = `(function(){var d=document.documentElement,s=false;try{var q=location.search,f=/[?&]splash=1(&|$)/.test(q);if(window.matchMedia('${REDUCED}').matches)s=true;else if(!f){if(/[?&]nosplash(=|&|$)/.test(q)||navigator.webdriver)s=true;else if(${SPLASH_MODE === 'session' ? 'true' : 'false'}){try{s=!!sessionStorage.getItem('${SPLASH_KEY}');}catch(e){}}}}catch(e){}d.classList.add(s?'splash-skip':'splash-running');})();`;

/** The same decision the script makes, for the client (and the unit tests). */
export function shouldSkipSplash(): boolean {
  if (typeof window === 'undefined') return true;
  const html = document.documentElement;
  if (html.classList.contains('splash-skip')) return true;
  if (html.classList.contains('splash-running')) return false;
  if (window.matchMedia?.(REDUCED).matches) return true;
  const forced = /[?&]splash=1(&|$)/.test(window.location.search);
  if (forced) return false;
  if (/[?&]nosplash(=|&|$)/.test(window.location.search) || navigator.webdriver) return true;
  return SPLASH_MODE === 'session' && readFlag();
}

function readFlag(): boolean {
  try {
    return !!window.sessionStorage.getItem(SPLASH_KEY);
  } catch {
    return false;
  }
}

/** True once the splash will not play, or has finished. */
export function isSplashDone(): boolean {
  if (typeof document === 'undefined') return false;
  const html = document.documentElement;
  return html.classList.contains('splash-skip') || html.classList.contains('splash-done');
}

/**
 * The end of the splash, however it ends (played out or skipped): remembers it for the session,
 * swaps `splash-running` for `splash-done` (which shows the header glass and reveals the word) and
 * tells the page.
 */
export function finishSplash(): void {
  try {
    window.sessionStorage.setItem(SPLASH_KEY, '1');
  } catch {
    // Storage can be blocked; the splash just plays again next load.
  }
  const html = document.documentElement;
  html.classList.remove('splash-running');
  html.classList.add('splash-done');
  window.dispatchEvent(new Event(SPLASH_EVENT));
}

/**
 * Runs `cb` once the splash is over: at once when it is skipped or has already finished, else on
 * `scoutlens:splash-done`. Returns an unsubscribe for effect cleanup.
 */
export function onSplashDone(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  if (isSplashDone()) {
    cb();
    return () => {};
  }
  const handler = () => {
    window.removeEventListener(SPLASH_EVENT, handler);
    cb();
  };
  window.addEventListener(SPLASH_EVENT, handler);
  return () => window.removeEventListener(SPLASH_EVENT, handler);
}
