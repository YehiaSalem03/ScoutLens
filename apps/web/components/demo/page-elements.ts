/** Finding a stop's elements on the page, and bringing them into view beside the card. */
import { pathOf } from './types';

const TOP_BAR = 56;
const GAP = 8;

/** The first match that is on screen: React keeps a hidden copy of a page while it streams. */
export function visible(selector: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (el) => el.getClientRects().length > 0,
    ) ?? null
  );
}

/**
 * The selector of a `data-demo` value in the page, never in the card. What follows a space is looked
 * for inside it, for a part of the page that cannot carry a value of its own.
 */
export function marked(value: string): string {
  const [name, ...inside] = value.split(' ');
  return [`#content [data-demo="${name}"]`, ...inside].join(' ');
}

/**
 * Whether a stop's page is the one in front. A team's tabs share a path, so a link that names a tab
 * is only there when that tab is.
 */
export function onPage(href: string, pathname: string): boolean {
  if (pathOf(href) !== pathname) return false;
  const tab = new URLSearchParams(href.split('?')[1]).get('tab');
  if (tab === null) return true;
  return (new URLSearchParams(window.location.search).get('tab') ?? 'overview') === tab;
}

/** A click the way a hand makes it: tabs switch on mouse down, which `click()` alone does not send. */
export function tap(el: HTMLElement): void {
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  el.click();
}

/** Puts focus on the page's heading; `quiet` draws no ring, for one who did not get there by key. */
export function focusHeading(quiet = false): void {
  const heading = visible('#content h1') ?? document.getElementById('content');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  if (quiet) {
    heading.setAttribute('data-demo-quiet', '');
    heading.addEventListener('blur', () => heading.removeAttribute('data-demo-quiet'), {
      once: true,
    });
  }
  heading.focus({ preventScroll: true });
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** The card's gap from the screen's edges, and the width from which it is not the whole width. */
const EDGE = 12;
const PHONE = 640;
/** The card's usual width (`sm:w-96`), and the least it can be beside what it talks about. */
const WIDE = 384;
const NARROW = 224;

interface Span {
  left: number;
  right: number;
  top: number;
}

/**
 * Puts the card beside what it must stay off: on the right where there is room, else on the left,
 * made narrower when the side is tight. With no room at either side it stays below. Says where the
 * card then is, in screen coordinates.
 */
function placeCard(card: HTMLElement, keep: DOMRect): Span {
  const screen = document.documentElement.clientWidth || window.innerWidth;
  const phone = window.innerWidth < PHONE;
  let left = false;
  let width = WIDE;
  const spaceRight = screen - keep.right - 2 * EDGE;
  const spaceLeft = keep.left - 2 * EDGE;
  if (!phone && spaceRight < WIDE) {
    if (spaceLeft >= WIDE) left = true;
    else if (Math.max(spaceLeft, spaceRight) >= NARROW) {
      left = spaceLeft >= spaceRight;
      width = Math.floor(Math.max(spaceLeft, spaceRight));
    }
  }
  card.toggleAttribute('data-left', left);
  card.style.width = phone || width === WIDE ? '' : `${width}px`;
  const own = card.offsetWidth;
  const from = left || phone ? EDGE : screen - own - EDGE;
  return { left: from, right: from + own, top: window.innerHeight - card.offsetHeight - EDGE };
}

/**
 * Places the card off `keep` and scrolls so that `keep` and the button to press are on screen, below
 * the top bar and clear of the card.
 */
export function bringIntoView(
  keep: HTMLElement,
  press: HTMLElement | null,
  card: HTMLElement | null,
): void {
  const rect = keep.getBoundingClientRect();
  const button = (press ?? keep).getBoundingClientRect();
  const cover = card && placeCard(card, rect);
  const under = (r: DOMRect) => !!cover && r.right > cover.left && r.left < cover.right;
  const bottom = cover && (under(rect) || under(button)) ? cover.top - GAP : window.innerHeight;
  const top = Math.min(rect.top, button.top);
  const end = Math.max(rect.bottom, button.bottom);
  if (top >= TOP_BAR && end <= bottom) return;
  const spare = bottom - TOP_BAR - (end - top);
  let by = top - TOP_BAR - (spare > 0 ? spare / 2 : GAP);
  if (press) {
    if (button.bottom - by > bottom) by = button.bottom - bottom;
    if (button.top - by < TOP_BAR) by = button.top - TOP_BAR - GAP;
  }
  window.scrollTo({
    top: Math.max(0, window.scrollY + by),
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}

/** Back to the card's own place and width, for a stop that has nothing on the page. */
export function resetCard(card: HTMLElement | null): void {
  card?.removeAttribute('data-left');
  if (card) card.style.width = '';
}
