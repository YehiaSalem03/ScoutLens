/**
 * Season radar: percentile of the position group's metrics, drawn as one polygon.
 *
 * Axes are the metrics the group is ranked on (key metrics first, then
 * catalog order) minus `neutral` ones, capped so the spokes stay readable. An axis without a
 * percentile (pool too small, rate with too few attempts) is left out rather than drawn at 0:
 * absence is not zero, and a polygon that dips to the centre would read as "worst in the league".
 * A rated centre-back or midfielder is drawn on every stat of the rating instead, against its pool.
 */
import {
  metricById,
  METRICS_CATALOG,
  ratingMetricIds,
  TUNABLES,
  type PositionGroupId,
} from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';
import { groupPoolLabel, poolLabel, primaryRating, type PlayerRating } from './rating-card';

export interface RadarAxis {
  metric_id: string;
  label: string;
  percentile: number;
  per90: number | null;
  total: number | null;
  unit: string;
  /** Players the percentile is read against, and their name: "67 midfielders". */
  pool_size: number;
  pool_label: string;
}

export function radarAxes(group: PositionGroupId, rows: readonly PlayerMetricRow[]): RadarAxis[] {
  const byId = new Map(rows.map((r) => [r.metric_id, r]));
  // Panel metrics have their own card and never take a spoke from the core set.
  const eligible = METRICS_CATALOG.filter(
    (m) => m.polarity !== 'neutral' && m.panel === null && m.groups.includes(group),
  );
  const ordered = [
    ...eligible.filter((m) => m.keyFor.includes(group)),
    ...eligible.filter((m) => !m.keyFor.includes(group)),
  ];
  const axes: RadarAxis[] = [];
  for (const m of ordered) {
    const r = byId.get(m.id);
    if (!r || r.percentile === null) continue;
    axes.push({
      metric_id: m.id,
      label: m.label,
      percentile: r.percentile,
      per90: r.per90,
      total: r.total,
      unit: m.unit,
      pool_size: r.pool_size,
      pool_label: groupPoolLabel(group, r.pool_size),
    });
    if (axes.length === TUNABLES.player.radarMaxAxes.value) break;
  }
  return axes;
}

/** The rating's stats in its own order. No cap: leaving one out would not be the rating. */
export function ratingAxes(rating: PlayerRating, rows: readonly PlayerMetricRow[]): RadarAxis[] {
  const byId = new Map(rows.map((r) => [r.metric_id, r]));
  return ratingMetricIds(rating.rating_group).flatMap((id) => {
    const percentile = rating.metrics.get(id)?.percentile ?? null;
    const def = metricById(id);
    if (!def || percentile === null) return [];
    return [
      {
        metric_id: id,
        label: def.label,
        percentile,
        per90: byId.get(id)?.per90 ?? null,
        total: byId.get(id)?.total ?? null,
        unit: def.unit,
        pool_size: rating.pool_size,
        pool_label: poolLabel(rating.rating_group, rating.pool_size),
      },
    ];
  });
}

export async function buildRadar(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'radar',
    title: 'Season radar',
    type: 'radar' as const,
    subtitle: 'Percentile within the position group, whole competition-season',
  };
  if (!ctx.positionGroup) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The player has no position group in this competition-season.',
    });
  }
  const rating = await primaryRating(ctx);
  const rows = await ctx.metrics();
  const axes = rating ? ratingAxes(rating, rows) : radarAxes(ctx.positionGroup, rows);
  const pool = rating && {
    pool_size: rating.pool_size,
    pool_label: poolLabel(rating.rating_group, rating.pool_size),
  };
  if (axes.length < TUNABLES.player.radarMinAxes.value) {
    return new CardBuilder({
      ...base,
      emptyReason: `Only ${axes.length} metric(s) have a percentile; a radar needs ${TUNABLES.player.radarMinAxes.value}. Percentiles need ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group and the minutes bar.`,
    });
  }
  const card = new CardBuilder({
    ...base,
    subtitle: pool
      ? `Percentile against ${pool.pool_label} on the stats behind the rating, whole competition-season`
      : base.subtitle,
    labels: axes.map((a) => a.label),
    series: [{ name: ctx.name, values: axes.map((a) => a.percentile) }],
    rows: axes.map((a) => ({ ...a })),
    meta: {
      position_group: ctx.positionGroup,
      comp_season: ctx.compSeason,
      scale: { min: 0, max: 100 },
      ...(rating && { rating_group: rating.rating_group, ...pool }),
    },
  });
  if (rating && pool && rating.rating_group !== 'CB') {
    card.note(`Percentiles are against ${pool.pool_label}, not all midfielders.`);
  }
  return card;
}
