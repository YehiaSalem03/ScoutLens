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

/**
 * A spring sampled as a CSS `linear()` easing, plus the time it takes to settle, so a CSS
 * animation (a dialog sheet, which Radix mounts and unmounts) moves with the same spring Motion
 * uses elsewhere. The curve goes 0 to 1 and may overshoot a little, like the spring does. The CSS
 * copy in app/theme.css (`--ease-spring-soft`, `--dur-spring-soft`) is checked against this in
 * lib/motion.test.ts.
 */
export function springEasing(
  s: { stiffness: number; damping: number; mass?: number },
  points = 24,
): { duration: number; css: string } {
  const mass = s.mass ?? 1;
  const w0 = Math.sqrt(s.stiffness / mass);
  const zeta = s.damping / (2 * Math.sqrt(s.stiffness * mass));
  const wd = w0 * Math.sqrt(Math.max(0, 1 - zeta * zeta));
  const at = (t: number): number =>
    zeta < 1
      ? 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
      : 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  // Settled: from here on the curve stays within 0.2% of 1. Walked in 5 ms steps, in seconds.
  let settle = 0;
  for (let t = 0; t < 5; t += 0.005) if (Math.abs(1 - at(t)) > 0.002) settle = t + 0.005;
  const duration = Math.ceil((settle * 1000) / 10) * 10;
  const samples = Array.from({ length: points }, (_, i) =>
    at(((i + 1) / points) * (duration / 1000))
      .toFixed(4)
      .replace(/\.?0+$/, ''),
  );
  return { duration, css: `linear(0, ${samples.slice(0, -1).join(', ')}, 1)` };
}
