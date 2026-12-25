/**
 * Key metrics of the player's position group, with the raw figure beside its percentile. A rated
 * centre-back or midfielder is shown the stats behind the rating, ranked in the rating's pool.
 */
import { keyMetricIds, metricById, ratingMetricIds, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';
import { poolLabel, primaryRating, ratingWeights, type PlayerRating } from './rating-card';

/**
 * Whether the player's minutes are enough for a stable per-90 of this metric: true once his
 * minutes reach `minutes_to_reliable`, false when they do not or when the metric is no more
 * stable than noise (r not above 0), null when reliability was not measured for the season.
 */
export function reliableOf(
  r: Pick<PlayerMetricRow, 'r_half' | 'minutes_to_reliable'>,
  minutes: number,
): boolean | null {
  if (r.r_half === undefined || r.r_half === null) return null;
  if (r.r_half <= 0) return false;
  if (r.minutes_to_reliable === undefined || r.minutes_to_reliable === null) return null;
  return minutes >= r.minutes_to_reliable;
}

/**
 * The shrinkage interval of one row, as plain numbers: the shrunk figure and its 80% interval in the
 * metric's units, and the percentile of the shrunk figure and of the two ends. Empty when the
 * player has no shrinkage row for the metric.
 */
export function intervalFields(r: PlayerMetricRow): Record<string, number> {
  if (r.shrunk == null || r.lo == null || r.hi == null) return {};
  return {
    shrunk: r.shrunk,
    interval_lo: r.lo,
    interval_hi: r.hi,
    ...(r.pct_lo != null && r.pct_hi != null
      ? { percentile_lo: r.pct_lo, percentile_hi: r.pct_hi }
      : {}),
  };
}

/**
 * One metric as a table row: the raw figure beside its percentile, with reliability and the shrinkage
 * interval. `estimate` is passed only where the season row is not a published figure, so it wins and
 * the row is flagged `estimated: true`. Undefined when the metric is not in the catalog or the player
 * has neither row.
 */
export function metricTableRow(
  id: string,
  r: PlayerMetricRow | undefined,
  estimate: PlayerMetricRow | undefined,
  minutes: number,
): MetricTableRow | undefined {
  const def = metricById(id);
  const row = estimate ?? r;
  if (!def || !row) return undefined;
  const common = {
    metric_id: id,
    label: def.label,
    unit: def.unit,
    kind: def.kind,
    polarity: def.polarity,
    pool_size: row.pool_size,
    minutes_to_reliable: row.minutes_to_reliable ?? null,
  };
  if (estimate || !r) {
    // Under the minutes bar: only the shrunk estimate exists. A rate metric keeps its percentage in
    // `total`, a per-90 metric in `per90`, the same places the published rows use.
    return {
      ...common,
      total: def.kind === 'rate' ? (row.shrunk ?? null) : null,
      per90: def.kind === 'rate' ? null : (row.shrunk ?? null),
      percentile: row.pct ?? null,
      reliable: false,
      estimated: true,
      ...intervalFields(row),
    };
  }
  return {
    ...common,
    total: r.total,
    per90: r.per90,
    percentile: r.percentile,
    reliable: reliableOf(r, minutes),
    estimated: false,
    ...intervalFields(r),
  };
}

export type MetricTableRow = Record<string, unknown> & {
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
  estimated: boolean;
};

/**
 * The caveat a card carries when some or all of its rows are estimates; undefined when none is.
 * A metric without a shrinkage model keeps its season total, so a card can hold both.
 */
export function estimateNote(rows: MetricTableRow[], ctx: PlayerCtx): string | undefined {
  const estimates = rows.filter((r) => r.estimated).length;
  if (estimates === 0) return undefined;
  const under = `the player has ${Math.round(ctx.minutes)} minutes, under the ${TUNABLES.metrics.minMinutesLeague.value}-minute bar for a per-90`;
  const pulled = `pulled towards the ${ctx.positionGroup} group in proportion to how little the player has played, and carries an 80% interval`;
  return estimates === rows.length
    ? `Estimates, not published figures: ${under}. Each figure is ${pulled}.`
    : `Rows marked ~ are estimates, not published figures: ${under}. Each estimate is ${pulled}; the other rows are the season's own figures.`;
}

/**
 * A row read in the rating's pool. A midfield pool is narrower than the one the 80% range was worked
 * out against, so the range goes; the centre-back pool is the position group, so it stays.
 */
export function ratedRow(row: MetricTableRow, rating: PlayerRating): MetricTableRow {
  const weight = ratingWeights(rating.rating_group).find((w) => w.metric_id === row.metric_id)!;
  const rated: MetricTableRow = {
    ...row,
    percentile: rating.metrics.get(row.metric_id)?.percentile ?? null,
    polarity: weight.direction,
    weight: weight.weight,
    pool_size: rating.pool_size,
    pool_label: poolLabel(rating.rating_group, rating.pool_size),
  };
  if (rating.rating_group !== 'CB') {
    for (const key of ['shrunk', 'interval_lo', 'interval_hi', 'percentile_lo', 'percentile_hi']) {
      delete rated[key];
    }
  }
  return rated;
}

export async function buildKeyMetricsTable(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'key_metrics_table',
    title: 'Key metrics',
    type: 'table' as const,
    subtitle: 'Whole competition-season; percentile is within the position group',
  };
  if (!ctx.positionGroup) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The player has no position group in this competition-season.',
    });
  }
  const byId = new Map((await ctx.metrics()).map((r) => [r.metric_id, r]));
  const estimated = new Map((await ctx.estimates()).map((r) => [r.metric_id, r]));
  const rating = await primaryRating(ctx);
  const ids = rating ? ratingMetricIds(rating.rating_group) : keyMetricIds(ctx.positionGroup);
  const rows = ids.flatMap((id) => {
    const row = metricTableRow(id, byId.get(id), estimated.get(id), ctx.minutes);
    return row ? [rating ? ratedRow(row, rating) : row] : [];
  });
  const pool = rating && poolLabel(rating.rating_group, rating.pool_size);
  if (rows.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'No metrics were computed for this player (under the minutes bar or no matching events).',
    });
  }
  const card = new CardBuilder({
    ...base,
    subtitle: pool
      ? `Whole competition-season; the stats behind the rating, percentile against ${pool}`
      : base.subtitle,
    rows,
    meta: {
      position_group: ctx.positionGroup,
      comp_season: ctx.compSeason,
      minutes: Math.round(ctx.minutes),
      ...(rating && {
        rating_group: rating.rating_group,
        pool_size: rating.pool_size,
        pool_label: pool,
      }),
    },
  });
  if (rating && rating.rating_group !== 'CB') {
    card.note(
      `Percentiles are against ${pool}, not all midfielders. No likely range is shown, because it was worked out against all midfielders.`,
    );
  }
  const note = estimateNote(rows, ctx);
  if (note) {
    card.note(note);
  } else if (rows.every((r) => r.percentile === null)) {
    card.note(
      `Percentiles are not published: the pool needs at least ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group.`,
    );
  }
  return card;
}
