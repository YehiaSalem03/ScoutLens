/** Key metrics of the player's position group, with the raw figure beside its percentile. */
import { keyMetricIds, metricById, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';

export async function buildKeyMetricsTable(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'key_metrics_table',
    title: 'Key metrics',
    type: 'table' as const,
    subtitle: 'Whole competition-season; percentile is within the position group',
  };
  if (!ctx.positionGroup) {
    return new CardBuilder({ ...base, emptyReason: 'The player has no position group in this competition-season.' });
  }
  const byId = new Map((await ctx.metrics()).map((r) => [r.metric_id, r]));
  const rows = keyMetricIds(ctx.positionGroup).flatMap((id) => {
    const def = metricById(id);
    const r = byId.get(id);
    if (!def || !r) return [];
    return [
      {
        metric_id: id,
        label: def.label,
        unit: def.unit,
        kind: def.kind,
        polarity: def.polarity,
        total: r.total,
        per90: r.per90,
        percentile: r.percentile,
        pool_size: r.pool_size,
      },
    ];
  });
  if (rows.length === 0) {
    return new CardBuilder({ ...base, emptyReason: 'No metrics were computed for this player (under the minutes bar or no matching events).' });
  }
  const card = new CardBuilder({ ...base, rows, meta: { position_group: ctx.positionGroup, comp_season: ctx.compSeason } });
  if (rows.every((r) => r.percentile === null)) {
    card.note(
      `Percentiles are not published: the pool needs at least ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group.`,
    );
  }
  return card;
}
