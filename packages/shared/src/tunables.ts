/**
 * Every threshold the analytics and AI layers use, in one place.
 *
 * Design position: a bare number in an analytics file cannot be audited, and a
 * number whose origin nobody remembers gets "tuned" until the tests pass.
 * Each entry therefore carries `provenance`: where the value came from (a
 * spec, a measurement, or an honest "design choice, revisit when X"). A test
 * (`tunables.test.ts`) fails on an empty provenance, so adding an unexplained
 * threshold breaks CI rather than review.
 */

export interface Tunable<T> {
  readonly value: T;
  /** Where the value came from and when to revisit it. Never empty. */
  readonly provenance: string;
}

function tunable<T>(value: T, provenance: string): Tunable<T> {
  return { value, provenance };
}

export const TUNABLES = {
  grounding: {
    /**
     * Small integers a sentence may use without citing a source. Withholding
     * them rejects ordinary English ("two of the five") as if it were an
     * invented statistic. Same set as the reference grounding check.
     */
    alwaysAllowedIntegers: tunable(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100] as readonly number[],
      'Ported behaviour from the skill grounding check (core/grounding.py ALWAYS_ALLOWED); revisit if evals show valid prose rejected.',
    ),
    /**
     * Absorbs binary float error so a figure written at its own precision is
     * not rejected by a difference in the fifteenth decimal place.
     */
    roundingEpsilon: tunable(
      1e-9,
      'Numerical guard far below one unit in the last written place (1e-1 at the coarsest); not a data threshold.',
    ),
    /** Divisors for k / m / bn forms of a figure; a card holding 8770000 may be quoted "8.77m". */
    scaleDivisors: tunable(
      [1_000, 1_000_000, 1_000_000_000] as readonly number[],
      'SI-style magnitude words used in prose; matches the skill grounding check.',
    ),
    /** Decimal places prose is written to when pre-rendering the string path. */
    prosePlaces: tunable(
      [0, 1, 2] as readonly number[],
      'Two places covers percentages and per-90 figures; the numeric rounding check covers finer precision.',
    ),
  },
  narration: {
    /** Upper bound on a narration, in characters, before the validator rejects it (PLAN §10 rule 8). */
    maxChars: tunable(
      320,
      'Design choice (PLAN §10 rule 8): fits a card footer without scrolling; revisit with Phase 6d eval lengths.',
    ),
    /** Upper bound on sentences in a narration (PLAN §10 rule 8). */
    maxSentences: tunable(
      3,
      'Design choice (PLAN §10 rule 8): one claim, one qualifier, one caveat; revisit with Phase 6d evals.',
    ),
  },
  windows: {
    /** Matches in the `last_5` window preset. */
    last5Matches: tunable(5, 'Short-form window used by the form trend (PLAN §4 periods row).'),
    /** Matches in the `last_10` window preset. */
    last10Matches: tunable(10, 'Medium-form window used by the form trend (PLAN §4 periods row).'),
  },
  /**
   * Player-metric eligibility. Read by the pipeline's player transforms, so it must stay
   * import-free (Node loads this file directly, see transforms/player/config.ts).
   */
  metrics: {
    /** Minutes a league player needs before a per-90 figure or percentile is published. */
    minMinutesLeague: tunable(
      900,
      'PLAN §9 per-90 row (league 900 = ten full matches); revisit if the pl1516 pool looks thin at the cut.',
    ),
    /** Minutes a tournament player needs; tournaments are 3-7 matches, so the bar is lower. */
    minMinutesTournament: tunable(
      270,
      'PLAN §9 per-90 row (tournament 270 = three full matches, a group stage).',
    ),
    /** Smallest position-group pool a percentile is published for; below it the rank is noise. */
    minPoolSize: tunable(
      20,
      'PLAN §9 percentile row (NULL if pool < 20); a rank among fewer than 20 players moves by 5 points per place.',
    ),
    /**
     * Attempts a rate metric needs before it ranks, keyed by metric id. A 100% pass rate
     * from 3 passes must not top the table.
     */
    minRateAttempts: tunable(
      { pass_completion_pct: 200, dribble_success_pct: 20, tackle_win_pct: 20 } as Readonly<
        Record<string, number>
      >,
      'Design choice (2c): about 10% of a full-time player season of the denominator event; revisit against the pl1516 attempt distribution.',
    ),
  },
  /** Wyscout progressive pass/carry rule (PLAN §9), distances toward the goal centre. */
  progressive: {
    /** StatsBomb coordinates are yards; the Wyscout thresholds are metres. */
    yardsPerMetre: tunable(1.0936, 'PLAN §9 progressive row: x1.0936 converts metres to yards.'),
    /** Gain needed when start and end are both in the own half. */
    ownHalfMetres: tunable(30, 'Wyscout definition (PLAN §9): 30 m closer to goal inside the own half.'),
    /** Gain needed when the move crosses the halfway line. */
    crossHalvesMetres: tunable(
      15,
      'Wyscout definition (PLAN §9): 15 m closer to goal when crossing halves.',
    ),
    /** Gain needed when start and end are both in the opponent half. */
    oppHalfMetres: tunable(
      10,
      'Wyscout definition (PLAN §9): 10 m closer to goal inside the opponent half.',
    ),
  },
  heatmap: {
    /** Bin edge in yards: 5 gives the 24 x 16 grid of PLAN §6 over the 120 x 80 pitch. */
    binYards: tunable(5, 'PLAN §6 heatmap_bins is 24 x 16 over 120 x 80 yards.'),
  },
} as const;

export interface FlatTunable {
  readonly path: string;
  readonly provenance: string;
}

/** Flattens the registry so a test can assert provenance on every leaf. */
export function listTunables(registry: object = TUNABLES, prefix = ''): FlatTunable[] {
  const out: FlatTunable[] = [];
  for (const [key, entry] of Object.entries(registry)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isTunable(entry)) {
      out.push({ path, provenance: entry.provenance });
    } else if (entry && typeof entry === 'object') {
      out.push(...listTunables(entry, path));
    }
  }
  return out;
}

function isTunable(entry: unknown): entry is Tunable<unknown> {
  return typeof entry === 'object' && entry !== null && 'value' in entry && 'provenance' in entry;
}
