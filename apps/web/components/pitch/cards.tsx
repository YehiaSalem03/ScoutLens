'use client';

/**
 * Adapters from the shared Card envelope to the pitch components. The API puts points in `rows`
 * and geometry in `meta`; these narrow them so `CardVisual` stays a plain switch.
 */
import type { Card } from '@scoutlens/shared';
import { ChancesMap } from './ChancesMap';
import { DefensiveMap } from './DefensiveMap';
import { Heatmap } from './Heatmap';
import { PassMap } from './PassMap';
import { readGrid } from './parse';
import { radarStanding } from '@/lib/charts/standing';
import { formatPer90 } from '@/lib/format';
import { Radar, type RadarSeries } from './Radar';
import { ShotMap } from './ShotMap';

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A rate (unit %) is its season figure; everything else reads per 90. */
const figureOf = (m: Record<string, unknown>, unit: string): number | null =>
  num(unit === '%' ? m.total : m.per90);

/**
 * The radar series with the figure behind each percentile and where it stands. A compare card
 * carries one row per axis with a value per player; a profile card carries one row per axis for its
 * single series.
 */
export function readRadarSeries(card: Card): RadarSeries[] {
  return card.series.flatMap((s, si) => {
    if (typeof s.name !== 'string' || !Array.isArray(s.values)) return [];
    const percentiles = s.values.map(num);
    const points = card.rows.map((row, i) => {
      const unit = str(row.unit);
      const values = Array.isArray(row.values) ? (row.values as Record<string, unknown>[]) : null;
      const mine = values
        ? (values.find((v) => v.player_id === s.player_id) ?? values[si])
        : card.series.length === 1
          ? row
          : undefined;
      if (!mine) return { readout: null, standing: null };
      const figure = figureOf(mine, unit);
      const percentile = percentiles[i] ?? null;
      const pool = num(mine.pool_size);
      const poolLabel = str(mine.pool_label);
      return {
        readout: figure === null ? null : formatPer90(figure, unit),
        standing:
          percentile === null || !pool || !poolLabel
            ? null
            : radarStanding({
                metricId: str(row.metric_id),
                percentile,
                pool,
                poolLabel,
                figure,
                unit,
              }),
      };
    });
    return [
      {
        name: s.name,
        values: percentiles,
        readouts: points.map((p) => p.readout),
        standings: points.map((p) => p.standing),
      },
    ];
  });
}

export function RadarCard({ card }: { card: Card }) {
  return <Radar title={card.title} axes={card.labels} series={readRadarSeries(card)} />;
}
export function ShotMapCard({ card }: { card: Card }) {
  return <ShotMap rows={card.rows} />;
}
export function HeatmapCard({ card }: { card: Card }) {
  return <Heatmap rows={card.rows} grid={readGrid(card.meta)} />;
}
export function PassMapCard({ card }: { card: Card }) {
  if (card.id === 'chances_created') return <ChancesMap rows={card.rows} />;
  return <PassMap rows={card.rows} />;
}
export function DefensiveMapCard({ card }: { card: Card }) {
  return <DefensiveMap rows={card.rows} />;
}
