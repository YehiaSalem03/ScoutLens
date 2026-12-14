/**
 * The ScoutLens match rating: a transparent 0-10 score for one player in one match.
 *
 * Design position: a pure function over the match counts the stats endpoint already holds, so
 * every point is hand-checkable. It starts at a base (6.0), adds weighted components, and
 * returns the components next to the result so a screen can show "how this was built". The
 * weights depend on the position group (TUNABLES.match.rating.weights); they are a design
 * choice, not fitted to results, and the methodology says so (docs/METRICS.md).
 * Arithmetic runs in hundredths of a point so the parts add up to the rating exactly.
 */
import { TUNABLES, type PositionGroupId } from '@scoutlens/shared';

const R = TUNABLES.match.rating;

export interface RatingInput {
  position_group: PositionGroupId | null;
  minutes: number;
  goals: number;
  xg: number;
  assists: number;
  xa: number;
  xt: number;
  /** Successful tackles plus interceptions. */
  tackles_interceptions: number;
  /** Dispossessed plus miscontrols. */
  turnovers: number;
  yellow_cards: number;
  red_cards: number;
}

export interface RatingPart {
  label: string;
  value: number;
}

export interface MatchRating {
  rating: number | null;
  rating_parts: RatingPart[];
}

const hundredths = (v: number): number => Math.round(v * 100);

/** The position group used when a player has none recorded (a substitute with no mapped slot). */
const FALLBACK_GROUP: PositionGroupId = 'DM_CM';

export function matchRating(input: RatingInput): MatchRating {
  if (input.minutes < R.minMinutes.value) return { rating: null, rating_parts: [] };
  const w = R.weights.value[input.position_group ?? FALLBACK_GROUP];

  const parts: { label: string; cents: number }[] = [
    { label: 'Starting point', cents: hundredths(R.base.value) },
    { label: 'Goals', cents: hundredths(input.goals * w.goal) },
    { label: 'Chance quality (xG)', cents: hundredths(input.xg * w.xg) },
    { label: 'Assists', cents: hundredths(input.assists * w.assist) },
    { label: 'Chances created (xA)', cents: hundredths(input.xa * w.xa) },
    { label: 'Moving the ball forward (xT)', cents: hundredths(input.xt * w.xt) },
    {
      label: 'Tackles and interceptions',
      cents: hundredths(input.tackles_interceptions * w.defensive),
    },
    { label: 'Turnovers', cents: hundredths(input.turnovers * w.turnover) },
    { label: 'Yellow cards', cents: hundredths(input.yellow_cards * R.yellowCard.value) },
    { label: 'Red cards', cents: hundredths(input.red_cards * R.redCard.value) },
  ];

  const raw = parts.reduce((s, p) => s + p.cents, 0);
  const clamped = Math.min(hundredths(R.max.value), Math.max(hundredths(R.min.value), raw));
  const out: RatingPart[] = parts
    .filter((p, i) => i === 0 || p.cents !== 0)
    .map((p) => ({ label: p.label, value: p.cents / 100 }));
  // A clamp is shown as its own line, so the parts always add up to the rating.
  if (clamped !== raw)
    out.push({ label: 'Kept within the 3 to 10 range', value: (clamped - raw) / 100 });
  return { rating: clamped / 100, rating_parts: out };
}
