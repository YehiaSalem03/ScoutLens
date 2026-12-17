/** Key metrics of the player's position group, with the raw figure beside its percentile. */
import { keyMetricIds, metricById, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';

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
  const rows = keyMetricIds(ctx.positionGroup).flatMap((id) => {
    const def = metricById(id);
    const r = byId.get(id);
    const e = r ? undefined : estimated.get(id);
    if (!def || (!r && !e)) return [];
    const row = r ?? (e as PlayerMetricRow);
    const common = {
      metric_id: id,
      label: def.label,
      unit: def.unit,
      kind: def.kind,
      polarity: def.polarity,
      pool_size: row.pool_size,
      minutes_to_reliable: row.minutes_to_reliable ?? null,
    };
    if (!r) {
      // Under the minutes bar: only the shrunk estimate exists. A rate metric keeps its percentage in
      // `total`, a per-90 metric in `per90`, the same places the published rows use.
      return [
        {
          ...common,
          total: def.kind === 'rate' ? (row.shrunk ?? null) : null,
          per90: def.kind === 'rate' ? null : (row.shrunk ?? null),
          percentile: row.pct ?? null,
          reliable: false,
          estimated: true,
          ...intervalFields(row),
        },
      ];
    }
    return [
      {
        ...common,
        total: r.total,
        per90: r.per90,
        percentile: r.percentile,
        reliable: reliableOf(r, ctx.minutes),
        estimated: false,
        ...intervalFields(r),
      },
    ];
  });
  if (rows.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'No metrics were computed for this player (under the minutes bar or no matching events).',
    });
  }
  const card = new CardBuilder({
    ...base,
    rows,
    meta: {
      position_group: ctx.positionGroup,
      comp_season: ctx.compSeason,
      minutes: Math.round(ctx.minutes),
    },
  });
  if (rows.every((r) => r.estimated)) {
    card.note(
      `Estimates, not published figures: the player has ${Math.round(ctx.minutes)} minutes, under the ${TUNABLES.metrics.minMinutesLeague.value}-minute bar for a per-90. Each figure is pulled towards the ${ctx.positionGroup} group in proportion to how little the player has played, and carries an 80% interval.`,
    );
  } else if (rows.every((r) => r.percentile === null)) {
    card.note(
      `Percentiles are not published: the pool needs at least ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group.`,
    );
  }
  return card;
}
