/**
 * The squad-lab contribution model: pure arithmetic, no database.
 *
 * Design position: the estimate is a transparent formula a scout can check on paper, not a
 * fitted model. A player's attacking contribution is (goals or npxG) + xA per 90; the team's
 * change is the difference between incoming and outgoing, scaled by the share of the slot's
 * minutes the incoming player plays and by a user-set league-strength adjustment. xG against is
 * never estimated (PLAN §1: event data cannot attribute chances conceded to one defender).
 * Everything returned is rounded to the steps in TUNABLES.squadLab, so the panel never shows more
 * precision than the method has.
 */
import { TUNABLES } from '@scoutlens/shared';

/** Per-90 attacking rates of one player-season; null = the metric row is absent or NULL. */
export interface PlayerRates {
  np_goals: number | null;
  npxg: number | null;
  xa: number | null;
}

export interface Contribution {
  /** Non-penalty goals (or npxG when finishing regresses) plus xA, per 90. */
  per90: number;
  /** Notes on any component that had to be assumed (e.g. counted as 0). */
  notes: string[];
}

/**
 * Attacking contribution per 90, or null when the player has neither component (no figures at
 * all). One missing component counts as 0 and is noted: a centre-back has no published goal
 * rate, and refusing the swap would make a defender-for-winger what-if impossible.
 */
export function contributionPer90(
  rates: PlayerRates,
  finishingRegresses: boolean,
): Contribution | null {
  const finishKey = finishingRegresses ? 'npxg' : 'np_goals';
  const finishLabel = finishingRegresses ? 'non-penalty xG' : 'non-penalty goals';
  const finish = rates[finishKey];
  if (finish === null && rates.xa === null) return null;
  const notes: string[] = [];
  if (finish === null)
    notes.push(`No ${finishLabel} per 90 is published for this player; counted as 0.`);
  if (rates.xa === null) notes.push('No xA per 90 is published for this player; counted as 0.');
  return { per90: (finish ?? 0) + (rates.xa ?? 0), notes };
}

/** Rounds to the nearest `step`; folds -0 to 0 so a "no change" never renders as "-0.0". */
export function roundTo(value: number, step: number): number {
  const rounded = Math.round(value / step) * step;
  // Multiples of 0.1 and 0.5 accumulate binary noise (0.30000000000000004); trim to 6 places.
  const clean = Number(rounded.toFixed(6));
  return clean === 0 ? 0 : clean;
}

/** One match of a player, the unit the split-half range is built from. */
export interface MatchRates {
  minutes: number;
  np_goals: number;
  npxg: number;
  xa: number;
}

/**
 * Standard error of a player's contribution per 90 from a split-half comparison.
 *
 * Matches (chronological) are split into a first and second half by count; each half's per-90
 * contribution is computed from its own minutes. Two halves give a sample sd of |h1 - h2| / sqrt(2)
 * and a standard error of the mean of that over sqrt(2), i.e. |h1 - h2| / 2. It is a crude
 * estimate from two points and says so in the assumptions list; it is returned only when both
 * halves have `minHalfMinutes`, because below that the gap is mostly one shot.
 */
export function splitHalfStdError(
  matches: readonly MatchRates[],
  finishingRegresses: boolean,
  minHalfMinutes: number = TUNABLES.squadLab.minHalfMinutes.value,
): number | null {
  const played = matches.filter((m) => m.minutes > 0);
  if (played.length < 2) return null;
  const cut = Math.ceil(played.length / 2);
  const per90 = (part: readonly MatchRates[]): { rate: number; minutes: number } => {
    const minutes = part.reduce((s, m) => s + m.minutes, 0);
    const total = part.reduce((s, m) => s + (finishingRegresses ? m.npxg : m.np_goals) + m.xa, 0);
    return { rate: minutes > 0 ? (total / minutes) * 90 : 0, minutes };
  };
  const first = per90(played.slice(0, cut));
  const second = per90(played.slice(cut));
  if (first.minutes < minHalfMinutes || second.minutes < minHalfMinutes) return null;
  return Math.abs(first.rate - second.rate) / 2;
}

export interface EstimateInput {
  outgoing: Contribution;
  incoming: Contribution;
  /** Share of the slot's 90 minutes the incoming player plays, 0..1. */
  minutesShare: number;
  /** League-strength scale on the whole change; 1 = none. */
  adjustment: number;
  /** Matches in the season the change is spread over (38 for a league). */
  matches: number;
  /** The team's xG for per match now; null when the xG model was not applied. */
  teamXgForPerMatch: number | null;
  /** Split-half standard errors per 90 of each player; null = could not be computed. */
  outgoingStdError: number | null;
  incomingStdError: number | null;
}

export interface Estimate {
  currentPerMatch: number | null;
  projectedPerMatch: number | null;
  deltaPerMatch: number;
  deltaSeasonGoals: number;
  /** null when either player's split-half error is unavailable. */
  range: {
    perMatchLow: number;
    perMatchHigh: number;
    seasonLow: number;
    seasonHigh: number;
  } | null;
}

/** Team change in xG for, per match and over the season, rounded for display. */
export function estimate(input: EstimateInput): Estimate {
  const T = TUNABLES.squadLab;
  const scale = input.minutesShare * input.adjustment;
  const deltaRaw = (input.incoming.per90 - input.outgoing.per90) * scale;
  const xgStep = T.xgRoundingStep.value;
  const goalStep = T.goalsRoundingStep.value;

  const seRaw =
    input.outgoingStdError === null || input.incomingStdError === null
      ? null
      : Math.sqrt(input.outgoingStdError ** 2 + input.incomingStdError ** 2) *
        scale *
        T.rangeStdErrors.value;

  return {
    currentPerMatch:
      input.teamXgForPerMatch === null ? null : roundTo(input.teamXgForPerMatch, xgStep),
    projectedPerMatch:
      input.teamXgForPerMatch === null ? null : roundTo(input.teamXgForPerMatch + deltaRaw, xgStep),
    deltaPerMatch: roundTo(deltaRaw, xgStep),
    deltaSeasonGoals: roundTo(deltaRaw * input.matches, goalStep),
    range:
      seRaw === null
        ? null
        : {
            perMatchLow: roundTo(deltaRaw - seRaw, xgStep),
            perMatchHigh: roundTo(deltaRaw + seRaw, xgStep),
            seasonLow: roundTo((deltaRaw - seRaw) * input.matches, goalStep),
            seasonHigh: roundTo((deltaRaw + seRaw) * input.matches, goalStep),
          },
  };
}
