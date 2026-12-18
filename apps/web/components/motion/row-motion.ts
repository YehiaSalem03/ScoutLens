import { dur, ease, spring, STAGGER, STAGGER_CAP } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/** A sort re-orders the rows with a slide only up to this many; a longer page re-orders at once. */
export const LAYOUT_ROW_LIMIT = 50;

/**
 * Motion props for a table row (`m.tr`): rows fade and lift in one after another the first time
 * they scroll into view (the first 12 staggered, the rest at once), and when a sort moves a row
 * that stays on the page it slides to its new place (`layout="position"`, so the cells are never
 * squashed) as long as the page has at most `LAYOUT_ROW_LIMIT` rows. Spread onto the row together
 * with `data-reveal`, which keeps the row visible when motion is off.
 */
export function useRowMotion(index: number, total: number) {
  const reduced = useReducedMotion();
  if (reduced) return {};
  const staggered = index < STAGGER_CAP;
  return {
    initial: { opacity: 0, y: 8 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.2 },
    transition: {
      duration: staggered ? dur.base : 0,
      ease: ease.out,
      delay: staggered ? index * STAGGER : 0,
      layout: spring.soft,
    },
    layout: total <= LAYOUT_ROW_LIMIT ? ('position' as const) : false,
  };
}
