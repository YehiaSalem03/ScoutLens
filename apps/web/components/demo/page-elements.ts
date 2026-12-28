/** Finding a stop's elements on the page, and bringing them into view beside the card. */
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

/** The selector of a `data-demo` value in the page, never in the card. */
export const marked = (value: string) => `#content [data-demo="${value}"]`;

export function focusHeading(): void {
  const heading = visible('#content h1') ?? document.getElementById('content');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus({ preventScroll: true });
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** The card's gap from the screen's edges, and the width from which it is not the whole width. */
const EDGE = 12;
const PHONE = 640;

/**
 * Puts the card on the left when on the right it would lie over the stop and the page leaves room
 * beside it, and says where it then is, in screen coordinates.
 */
function placeCard(card: HTMLElement, stop: DOMRect): { left: number; right: number; top: number } {
  const width = card.offsetWidth;
  const phone = window.innerWidth < PHONE;
  const left =
    !phone && stop.right > window.innerWidth - width - EDGE && stop.left >= width + 2 * EDGE;
  card.toggleAttribute('data-left', left);
  const from = left || phone ? EDGE : window.innerWidth - width - EDGE;
  return { left: from, right: from + width, top: window.innerHeight - card.offsetHeight - EDGE };
}

/**
 * Scrolls the stop between the top bar and the bottom of the screen, above the card when it fits
 * there. The button to press must clear the card in any case.
 */
export function bringIntoView(
  target: HTMLElement,
  press: HTMLElement | null,
  card: HTMLElement | null,
): void {
  const rect = target.getBoundingClientRect();
  const button = (press ?? target).getBoundingClientRect();
  const cover = card && placeCard(card, rect);
  const under = (r: DOMRect) => !!cover && r.right > cover.left && r.left < cover.right;
  const fits = !!cover && rect.height <= cover.top - TOP_BAR;
  const bottom =
    cover && (under(button) ? !!press || fits : under(rect) && fits)
      ? cover.top
      : window.innerHeight;
  if (rect.top >= TOP_BAR && rect.bottom <= bottom && button.bottom <= bottom) return;
  const spare = bottom - TOP_BAR - rect.height;
  let by = rect.top - TOP_BAR - (spare > 0 ? spare / 2 : GAP);
  if (press) {
    if (button.bottom - by > bottom - GAP) by = button.bottom - bottom + GAP;
    if (button.top - by < TOP_BAR) by = button.top - TOP_BAR - GAP;
  }
  window.scrollTo({
    top: Math.max(0, window.scrollY + by),
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}
