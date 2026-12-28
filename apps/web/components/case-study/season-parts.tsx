/** The small shapes of the season board's drawing. No client code, like the drawing itself. */
import type { CaseStudyPlayer } from '@/lib/api';

/** A found player is a ScoutLens pick, so red; anyone else is a plain magnet. */
export const tone = (p: CaseStudyPlayer): string =>
  p.found ? 'var(--magnet-red)' : 'var(--magnet-neutral)';

/** Keeps a name readable where it crosses a line of the board. */
export const halo = {
  stroke: 'var(--case-grass)',
  strokeWidth: 0.8,
  style: { paintOrder: 'stroke' },
};
