/**
 * The sums behind the ScoutLens match rating, shared by the API (full match) and the replay (live).
 *
 * It starts at a base, adds weighted components and returns them next to the result, so every
 * point is hand-checkable. The weights depend on the position group
 * (TUNABLES.match.rating.weights). Arithmetic runs in hundredths of a point so the parts add up
 * to the rating exactly.
 */
import type { PositionGroupId } from './metrics-catalog';
import { TUNABLES } from './tunables';

const R = TUNABLES.match.rating;

export interface RatingCounts {
  goals: number;
  xg: number;
  assists: number;
  xa: number;
  xt: number;
  /** Successful tackles plus interceptions. */
  tackles_interceptions: number;
  /** Dispossessed plus miscontrols. */
  turnovers: number;
  /** Left out where cards are not counted, which adds no line. */
  yellow_cards?: number;
  red_cards?: number;
}

export interface MatchRatingPart {
  label: string;
  value: number;
}

const hundredths = (v: number): number => Math.round(v * 100);

/** The position group used when a player has none recorded (a substitute with no mapped slot). */
const FALLBACK_GROUP: PositionGroupId = 'DM_CM';

export function ratingFromCounts(
  counts: RatingCounts,
  group: PositionGroupId | null,
  minutes: number,
): { rating: number | null; parts: MatchRatingPart[] } {
  if (minutes < R.minMinutes.value) return { rating: null, parts: [] };
  const w = R.weights.value[group ?? FALLBACK_GROUP];

  const parts: { label: string; cents: number }[] = [
    { label: 'Starting point', cents: hundredths(R.base.value) },
    { label: 'Goals', cents: hundredths(counts.goals * w.goal) },
    { label: 'Chance quality (xG)', cents: hundredths(counts.xg * w.xg) },
    { label: 'Assists', cents: hundredths(counts.assists * w.assist) },
    { label: 'Chances created (xA)', cents: hundredths(counts.xa * w.xa) },
    { label: 'Moving the ball forward (xT)', cents: hundredths(counts.xt * w.xt) },
    {
      label: 'Tackles and interceptions',
      cents: hundredths(counts.tackles_interceptions * w.defensive),
    },
    { label: 'Turnovers', cents: hundredths(counts.turnovers * w.turnover) },
    { label: 'Yellow cards', cents: hundredths((counts.yellow_cards ?? 0) * R.yellowCard.value) },
    { label: 'Red cards', cents: hundredths((counts.red_cards ?? 0) * R.redCard.value) },
  ];

  const raw = parts.reduce((s, p) => s + p.cents, 0);
  const clamped = Math.min(hundredths(R.max.value), Math.max(hundredths(R.min.value), raw));
  const out: MatchRatingPart[] = parts
    .filter((p, i) => i === 0 || p.cents !== 0)
    .map((p) => ({ label: p.label, value: p.cents / 100 }));
  // A clamp is shown as its own line, so the parts always add up to the rating.
  if (clamped !== raw)
    out.push({ label: 'Kept within the 3 to 10 range', value: (clamped - raw) / 100 });
  return { rating: clamped / 100, parts: out };
}
