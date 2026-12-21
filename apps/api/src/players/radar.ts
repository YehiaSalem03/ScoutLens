/**
 * Season radar: percentile of the position group's metrics, drawn as one polygon.
 *
 * Design position: axes are the metrics the group is ranked on (key metrics first, then
 * catalog order) minus `neutral` ones, capped so the spokes stay readable. An axis without a
 * percentile (pool too small, rate with too few attempts) is left out rather than drawn at 0:
 * absence is not zero, and a polygon that dips to the centre would read as "worst in the league".
 */
import { METRICS_CATALOG, TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';

export interface RadarAxis {
  metric_id: string;
  label: string;
  percentile: number;
  per90: number | null;
  total: number | null;
  unit: string;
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
    });
    if (axes.length === TUNABLES.player.radarMaxAxes.value) break;
  }
  return axes;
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
  const axes = radarAxes(ctx.positionGroup, await ctx.metrics());
  if (axes.length < TUNABLES.player.radarMinAxes.value) {
    return new CardBuilder({
      ...base,
      emptyReason: `Only ${axes.length} metric(s) have a percentile; a radar needs ${TUNABLES.player.radarMinAxes.value}. Percentiles need ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group and the minutes bar.`,
    });
  }
  return new CardBuilder({
    ...base,
    labels: axes.map((a) => a.label),
    series: [{ name: ctx.name, values: axes.map((a) => a.percentile) }],
    rows: axes as unknown as Record<string, unknown>[],
    meta: {
      position_group: ctx.positionGroup,
      comp_season: ctx.compSeason,
      scale: { min: 0, max: 100 },
    },
  });
}
