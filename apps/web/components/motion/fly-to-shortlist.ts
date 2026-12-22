import { ease } from '@/lib/motion';

const FLIGHT_MS = 500;
/** The magnet's side in px (`size-6`). */
const SIZE = 24;

/**
 * A small magnet flies from the button that added a player to the shortlist link in the top bar.
 * Decorative only: it is hidden from assistive tech, takes no clicks and removes itself. Nothing
 * happens under reduced motion, or when either end is not on the page.
 *
 * Takes the button's rect, not the button: the button turns into a link or unmounts on add, so
 * the caller measures it before writing to the store.
 */
export function flyToShortlist(from: DOMRect | null | undefined): void {
  if (!from?.width || !from.height) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const to = [...document.querySelectorAll('[data-shortlist-target]')]
    .map((el) => el.getBoundingClientRect())
    .find((r) => r.width > 0 && r.height > 0);
  if (!to) return;
  const magnet = document.createElement('div');
  if (!magnet.animate) return;

  magnet.setAttribute('aria-hidden', 'true');
  magnet.setAttribute('data-testid', 'shortlist-flight');
  magnet.className =
    'pointer-events-none fixed z-40 size-6 rounded-token bg-magnet-red shadow-magnet print:hidden';
  const x = from.left + from.width / 2;
  const y = from.top + from.height / 2;
  magnet.style.left = `${x - SIZE / 2}px`;
  magnet.style.top = `${y - SIZE / 2}px`;
  document.body.append(magnet);

  const dx = to.left + to.width / 2 - x;
  const dy = to.top + to.height / 2 - y;
  const flight = magnet.animate(
    [
      { transform: 'translate(0px, 0px) scale(1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(0.5)` },
    ],
    { duration: FLIGHT_MS, easing: `cubic-bezier(${ease.chalk.join(', ')})`, fill: 'forwards' },
  );
  flight.onfinish = flight.oncancel = () => magnet.remove();
}
