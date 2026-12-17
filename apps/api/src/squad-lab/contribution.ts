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

/**
 * What the shrinkage model (data/ml/ml/shrinkage) says about one player's contribution per 90: the
 * shrunk rate, the variance of the rate itself, and the variance of one 90 minutes of play around
 * it. Components are summed (np_goals or npxG, plus xA), treated as independent.
 */
export interface RateSpread {
  mean: number;
  /** Variance of the rate itself (posterior sd squared). */
  rateVar: number;
  /** Variance of one 90 minutes of play around the rate: the noise a future stretch adds. */
  unitVar: number;
}

/** One component row of player_season_shrunk. */
export interface ShrunkRate {
  shrunk: number;
  post_sd: number;
  unit_var: number | null;
}

/**
 * Spread of a contribution from its component rows, or null when a component the contribution uses
 * has no shrinkage row or no sampling variance (a rate metric, which contribution never uses).
 */
export function spreadOf(
  finish: ShrunkRate | null,
  xa: ShrunkRate | null,
): RateSpread | null {
  const parts = [finish, xa].filter((p): p is ShrunkRate => p !== null);
  if (parts.length === 0 || parts.some((p) => p.unit_var === null)) return null;
  return {
    mean: parts.reduce((s, p) => s + p.shrunk, 0),
    rateVar: parts.reduce((s, p) => s + p.post_sd ** 2, 0),
    unitVar: parts.reduce((s, p) => s + (p.unit_var ?? 0), 0),
  };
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
  /** Shrinkage spread of each player's contribution; null = no shrinkage estimate for them. */
  outgoingSpread: RateSpread | null;
  incomingSpread: RateSpread | null;
}

export interface Estimate {
  currentPerMatch: number | null;
  projectedPerMatch: number | null;
  deltaPerMatch: number;
  deltaSeasonGoals: number;
  /** null when either player has no shrinkage estimate. */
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

  const range = rangeOf(input, scale, deltaRaw);

  return {
    currentPerMatch:
      input.teamXgForPerMatch === null ? null : roundTo(input.teamXgForPerMatch, xgStep),
    projectedPerMatch:
      input.teamXgForPerMatch === null ? null : roundTo(input.teamXgForPerMatch + deltaRaw, xgStep),
    deltaPerMatch: roundTo(deltaRaw, xgStep),
    deltaSeasonGoals: roundTo(deltaRaw * input.matches, goalStep),
    range:
      range === null
        ? null
        : {
            perMatchLow: roundTo(range.low, xgStep),
            perMatchHigh: roundTo(range.high, xgStep),
            seasonLow: roundTo(range.low * input.matches, goalStep),
            seasonHigh: roundTo(range.high * input.matches, goalStep),
          },
  };
}

/**
 * The 80% posterior predictive range of the change per match. Each player's contribution over the
 * stretch they would play is the shrunk rate plus the noise of that many minutes: variance of the
 * rate plus unit variance over the 90s played (the share of the slot, over the matches). The range
 * is centred on the shrunk difference and widened to hold the headline figure, which is computed
 * from the raw rates and can sit a little outside it for a player with few minutes.
 */
function rangeOf(
  input: EstimateInput,
  scale: number,
  headline: number,
): { low: number; high: number } | null {
  if (input.outgoingSpread === null || input.incomingSpread === null) return null;
  const { outgoingSpread: o, incomingSpread: i } = input;
  const exposure = Math.max(input.minutesShare * input.matches, 1e-9);
  const variance = o.rateVar + i.rateVar + (o.unitVar + i.unitVar) / exposure;
  const half = scale * Math.sqrt(variance) * TUNABLES.squadLab.rangeStdErrors.value;
  const centre = (i.mean - o.mean) * scale;
  return { low: Math.min(centre - half, headline), high: Math.max(centre + half, headline) };
}
