/**
 * Weak positions: which position groups of the squad rank low against the competition.
 *
 * Design position: the pipeline already weights each group's key-metric percentiles by minutes
 * (`position_strength`). A group with too few minutes of ranked players has a NULL percentile
 * and is listed as "not scored" rather than dropped or read as weak: absence is not zero.
 * Weak/strong are cuts of that percentile from `TUNABLES.teamView`; `outlier` additionally marks
 * a group the categorical-anomaly check finds far from the squad's other groups.
 */
import { ordinal, TUNABLES } from '@scoutlens/shared';
import { flagCategorical } from '../analytics/anomalies/anomalies';
import { CardBuilder } from '../cards/card';
import { POSITION_LABELS, type PositionRow, type TeamCtx } from './context';

export type PositionStatus = 'weak' | 'typical' | 'strong';

export function statusOf(percentile: number): PositionStatus {
  const T = TUNABLES.teamView;
  if (percentile <= T.weakPositionPercentile.value) return 'weak';
  if (percentile >= T.strongPositionPercentile.value) return 'strong';
  return 'typical';
}

/** Scored groups weakest first, with the outlier flag; groups without a percentile are returned apart. */
export function scorePositions(rows: readonly PositionRow[]) {
  const scored = rows.filter(
    (r): r is PositionRow & { weighted_percentile: number } => r.weighted_percentile !== null,
  );
  const unscored = rows.filter((r) => r.weighted_percentile === null);
  // "How far from perfect" so that a dominant value means a dominant weakness.
  const flagged = new Set(
    flagCategorical(
      scored.map((r) => r.position_group),
      scored.map((r) => 100 - r.weighted_percentile),
      { seriesName: 'weakness' },
    ).map((f) => f.label),
  );
  const out = scored
    .map((r) => ({
      position_group: r.position_group,
      label: POSITION_LABELS[r.position_group],
      weighted_percentile: r.weighted_percentile,
      minutes: r.minutes,
      status: statusOf(r.weighted_percentile),
      outlier: flagged.has(r.position_group),
      // The pre-filtered search a weak group leads to.
      search: { pos: r.position_group },
    }))
    .sort((a, b) => a.weighted_percentile - b.weighted_percentile);
  return { scored: out, unscored };
}

export async function buildWeakPositions(ctx: TeamCtx): Promise<CardBuilder> {
  const { scored, unscored } = scorePositions(await ctx.positions());
  const base = {
    id: 'weak_positions',
    title: 'Position strength',
    type: 'bar' as const,
    subtitle: "Minutes-weighted percentile of each group's key metrics against the competition",
  };
  if (scored.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: `No position group is scored: a group needs ${TUNABLES.team.minGroupMinutes.value} minutes of players with a published percentile (percentiles need a pool of ${TUNABLES.metrics.minPoolSize.value} in the competition).`,
    });
  }
  const weak = scored.filter((r) => r.status === 'weak');
  // Targets only for weak groups: the point of finding one is to look for who would fix it.
  const targets = new Map(
    await Promise.all(
      weak.map(
        async (r) =>
          [
            r.position_group,
            await ctx.targets(r.position_group, TUNABLES.actions.maxTargets.value),
          ] as const,
      ),
    ),
  );
  const card = new CardBuilder({
    ...base,
    labels: scored.map((r) => r.label),
    rows: scored.map((r) =>
      targets.has(r.position_group) ? { ...r, targets: targets.get(r.position_group) } : r,
    ),
    insight: weak.length
      ? `Weakest: ${weak.map((r) => `${r.label} (${ordinal(Math.round(r.weighted_percentile))} percentile)`).join(', ')}.`
      : `No group is in the bottom third; the lowest is ${scored[0]!.label} (${ordinal(Math.round(scored[0]!.weighted_percentile))} percentile).`,
    meta: {
      unscored: unscored.map((r) => ({ position_group: r.position_group, minutes: r.minutes })),
    },
  });
  if (unscored.length) {
    card.note(
      `Not scored (under ${TUNABLES.team.minGroupMinutes.value} minutes of ranked players): ${unscored.map((r) => POSITION_LABELS[r.position_group]).join(', ')}.`,
    );
  }
  return card;
}
