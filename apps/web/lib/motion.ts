/**
 * The shared Motion values. Components take their springs, durations and easings from here so the
 * whole app moves with one voice; nothing invents its own numbers. CSS counterparts live in
 * app/theme.css (`--dur-*`, `--ease-chalk`) and must stay in step.
 */

type Bezier = [number, number, number, number];

export const spring = {
  /** A magnet dropping and snapping onto the board. */
  magnet: { type: 'spring', stiffness: 520, damping: 30, mass: 0.9 },
  /** Cards and panels settling. */
  soft: { type: 'spring', stiffness: 220, damping: 26 },
  /** Pointer tilt following the cursor. */
  tilt: { type: 'spring', stiffness: 300, damping: 20 },
} as const;

/** Seconds. */
export const dur = { fast: 0.14, base: 0.24, slow: 0.48, hero: 0.8, count: 1.4 } as const;

export const ease: { out: Bezier; chalk: Bezier } = {
  out: [0.2, 0.7, 0.2, 1],
  chalk: [0.65, 0, 0.35, 1],
};

/** Seconds between siblings in a staggered list (`--stagger` in theme.css is 35ms). */
export const STAGGER = 0.035;
/** Rows past this many appear at once, so a long table never feels slow. */
export const STAGGER_CAP = 12;
