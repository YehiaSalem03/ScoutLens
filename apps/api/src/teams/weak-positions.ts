/**
 * Weak positions: which position groups of the squad rank low against the competition.
 *
 * Design position: the pipeline already weights each group's key-metric percentiles by minutes
 * (`position_strength`). A group with too few minutes of ranked players has a NULL percentile
 * and is listed as "not scored" rather than dropped or read as weak: absence is not zero.
 * Weak/strong are cuts of that percentile from `TUNABLES.teamView`; `outlier` additionally marks
 * a group the categorical-anomaly check finds far from the squad's other groups.
 */
import {
  ARCHETYPES,
  metricById,
  ordinal,
  shortlistByType,
  TUNABLES,
  type Archetype,
  type PositionGroupId,
} from '@scoutlens/shared';
import { flagCategorical } from '../analytics/anomalies/anomalies';
import { CardBuilder } from '../cards/card';
import {
  POSITION_LABELS,
  type PositionRow,
  type TargetPoolRow,
  type TargetRow,
  type TeamCtx,
} from './context';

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

/** The listed players of the given types, by the shortlist rule, each with the type that listed them. */
function byType(
  pool: readonly TargetPoolRow[],
  types: readonly Archetype[],
  limit: number,
): TargetRow[] {
  const players = new Map(pool.map((p) => [p.player_id, p]));
  const labels = new Map(types.map((t) => [t.id, t.label]));
  return shortlistByType(pool, types, limit).map((pick) => {
    const { player_id, name, team, minutes, role_label } = players.get(pick.player_id)!;
    return {
      player_id,
      name,
      team,
      weighted_percentile: pick.score,
      minutes,
      role_label,
      type_id: pick.type_id,
      type_label: labels.get(pick.type_id)!,
    };
  });
}

/** Why a type lists nobody, in words. */
function emptyTypeReason(pool: readonly TargetPoolRow[], type: Archetype): string {
  const who = `No player from another team with at least ${TUNABLES.metrics.minMinutesLeague.value} minutes in this position`;
  if (pool.length === 0) return `${who} has ranked figures.`;
  if (type.thresholds.length === 0)
    return `${who} has a ranked figure for what this type measures.`;
  const floors = type.thresholds.map(
    (f) => `${metricById(f.metric_id)!.label} at the ${ordinal(f.min)} percentile or higher`,
  );
  return `${who} meets this type's minimum: ${floors.join(' and ')}.`;
}

/** The search that ranks by a type, in the URL's own `metric:number` form. */
function typeSearch(type: Archetype) {
  const pairs = (list: (readonly [string, number])[]) =>
    list.map(([id, n]) => `${id}:${n}`).join(',') || null;
  return {
    pos: type.position,
    profile: type.id,
    weights: pairs(type.weights.map((w) => [w.metric_id, w.weight] as const)),
    min: pairs(type.thresholds.map((t) => [t.metric_id, t.min] as const)),
    minMinutes: TUNABLES.metrics.minMinutesLeague.value,
  };
}

/** A weak group's first list of targets, and the list of each of its player types. */
async function suggestionsFor(ctx: TeamCtx, group: PositionGroupId) {
  const limit = TUNABLES.actions.maxTargets.value;
  const types = ARCHETYPES.filter((a) => a.position === group);
  // A group without types (goalkeepers) keeps the equal average whatever the rule says.
  if (types.length === 0) return { targets: await ctx.targets(group, limit) };
  const pool = await ctx.targetPool(group);
  return {
    targets:
      ctx.targetRule === 'by_type' ? byType(pool, types, limit) : await ctx.targets(group, limit),
    types: types.map((type) => {
      const players = byType(pool, [type], limit);
      return {
        id: type.id,
        label: type.label,
        search: typeSearch(type),
        players,
        empty_reason: players.length ? null : emptyTypeReason(pool, type),
      };
    }),
  };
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
  const suggestions = new Map(
    await Promise.all(
      weak.map(
        async (r) => [r.position_group, await suggestionsFor(ctx, r.position_group)] as const,
      ),
    ),
  );
  const card = new CardBuilder({
    ...base,
    labels: scored.map((r) => r.label),
    rows: scored.map((r) => ({ ...r, ...suggestions.get(r.position_group) })),
    insight: weak.length
      ? `Weakest: ${weak.map((r) => `${r.label} (${ordinal(Math.round(r.weighted_percentile))} percentile)`).join(', ')}.`
      : `No group is in the bottom third; the lowest is ${scored[0]!.label} (${ordinal(Math.round(scored[0]!.weighted_percentile))} percentile).`,
    meta: {
      target_rule: ctx.targetRule,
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
