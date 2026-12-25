/**
 * Weak positions: which position groups of the squad rank low against the competition.
 *
 * Design position: the pipeline already weights each group's key-metric percentiles by minutes
 * (`position_strength`). A group with too few minutes of ranked players has a NULL percentile
 * and is listed as "not scored" rather than dropped or read as weak: absence is not zero.
 * Weak/strong are cuts of that percentile from `TUNABLES.teamView`; `outlier` additionally marks
 * a group the categorical-anomaly check finds far from the squad's other groups. Where the build
 * rated centre-backs and midfielders, their strength and their targets come from those ratings.
 */
import {
  ARCHETYPES,
  metricById,
  ordinal,
  RATINGS,
  shortlistByType,
  TUNABLES,
  type Archetype,
  type PositionGroupId,
  type RatingGroupId,
} from '@scoutlens/shared';
import { flagCategorical } from '../analytics/anomalies/anomalies';
import { CardBuilder } from '../cards/card';
import { poolLabel, ratingGroupsOf } from '../players/rating-card';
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

/** Takes turns between the lists, naming nobody twice, until `limit` players. */
export function takeTurns(lists: readonly (readonly TargetRow[])[], limit: number): TargetRow[] {
  const out = new Map<number, TargetRow>();
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const player = list[i];
      if (player && out.size < limit && !out.has(player.player_id))
        out.set(player.player_id, player);
    }
  }
  return [...out.values()];
}

/**
 * The first list of a group on the all-round rule. Centre-backs are ordered by their rating;
 * midfield takes turns between the best 6s and the best 8s and also returns each group's own list.
 * A group the build did not rate keeps the equal average of the key metrics.
 */
async function allRound(ctx: TeamCtx, group: PositionGroupId, limit: number) {
  const pools = await ctx.ratingPools();
  const groups = ratingGroupsOf(group);
  if (!groups.some((g) => pools[g])) return { targets: await ctx.targets(group, limit) };
  const lists = await Promise.all(
    groups.map(async (g) => ({
      rating_group: g,
      label: RATINGS[g].label,
      players: await ctx.ratingTargets(g, limit),
    })),
  );
  const targets = takeTurns(
    lists.map((l) => l.players),
    limit,
  );
  return groups.length > 1 ? { targets, rating_lists: lists } : { targets };
}

/** A weak group's first list of targets, and the list of each of its player types. */
async function suggestionsFor(ctx: TeamCtx, group: PositionGroupId) {
  const limit = TUNABLES.actions.maxTargets.value;
  const types = ARCHETYPES.filter((a) => a.position === group);
  // A group without types (goalkeepers) keeps the equal average whatever the rule says.
  if (types.length === 0) return { targets: await ctx.targets(group, limit) };
  const pool = await ctx.targetPool(group);
  return {
    ...(ctx.targetRule === 'by_type'
      ? { targets: byType(pool, types, limit) }
      : await allRound(ctx, group, limit)),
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

/** The pools behind a group's strength, when the build rated it: "36 holding midfielders and ...". */
function ratedPools(
  group: PositionGroupId,
  pools: Partial<Record<RatingGroupId, number>>,
): string | null {
  const labels = ratingGroupsOf(group).flatMap((g) => {
    const size = pools[g];
    return size ? [poolLabel(g, size)] : [];
  });
  return labels.length ? labels.join(' and ') : null;
}

export async function buildWeakPositions(ctx: TeamCtx): Promise<CardBuilder> {
  const { scored, unscored } = scorePositions(await ctx.positions());
  const pools = await ctx.ratingPools();
  const rated = scored.flatMap((r) => {
    const pool = ratedPools(r.position_group, pools);
    return pool ? [{ ...r, pool }] : [];
  });
  const base = {
    id: 'weak_positions',
    title: 'Position strength',
    type: 'bar' as const,
    subtitle: `Minutes-weighted percentile of each group's key metrics against the competition${rated.length ? '; the position rating for centre-backs and midfielders' : ''}`,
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
  // A rating is a score out of 100, so it is not worded as a percentile.
  const figure = (r: (typeof scored)[number]) => {
    const value = Math.round(r.weighted_percentile);
    return rated.some((x) => x.position_group === r.position_group)
      ? `rating ${value}`
      : `${ordinal(value)} percentile`;
  };
  const card = new CardBuilder({
    ...base,
    labels: scored.map((r) => r.label),
    rows: scored.map((r) => {
      const pool = rated.find((x) => x.position_group === r.position_group)?.pool;
      return {
        ...r,
        ...(pool && { basis: 'rating', pool_label: pool }),
        ...suggestions.get(r.position_group),
      };
    }),
    insight: weak.length
      ? `Weakest: ${weak.map((r) => `${r.label} (${figure(r)})`).join(', ')}.`
      : `No group is in the bottom third; the lowest is ${scored[0]!.label} (${figure(scored[0]!)}).`,
    meta: {
      target_rule: ctx.targetRule,
      unscored: unscored.map((r) => ({ position_group: r.position_group, minutes: r.minutes })),
    },
  });
  for (const r of rated) {
    card.note(
      r.position_group === 'CB'
        ? `${r.label} strength uses the centre-back rating, against ${r.pool}.`
        : `${r.label} strength uses each midfielder's own rating, against ${r.pool}.`,
    );
  }
  if (unscored.length) {
    card.note(
      `Not scored (under ${TUNABLES.team.minGroupMinutes.value} minutes of ranked players): ${unscored.map((r) => POSITION_LABELS[r.position_group]).join(', ')}.`,
    );
  }
  return card;
}
