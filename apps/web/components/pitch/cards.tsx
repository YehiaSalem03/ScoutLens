'use client';

/**
 * Adapters from the shared Card envelope to the pitch components. The API puts points in `rows`
 * and geometry in `meta` (PLAN section 1); these narrow them so `CardVisual` stays a plain switch.
 */
import type { Card } from '@scoutlens/shared';
import { ChancesMap } from './ChancesMap';
import { DefensiveMap } from './DefensiveMap';
import { Heatmap } from './Heatmap';
import { PassMap } from './PassMap';
import { readGrid } from './parse';
import { formatPer90 } from '@/lib/format';
import { Radar, type RadarSeries } from './Radar';
import { ShotMap } from './ShotMap';

type Measure = { per90: number | null; total: number | null; unit: string };

function readout(m: Measure | null | undefined): string | null {
  if (!m) return null;
  // A rate (unit %) is its season figure; everything else reads per 90.
  const value = m.unit === '%' ? m.total : m.per90;
  return value === null || value === undefined ? null : formatPer90(value, m.unit);
}

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/**
 * The radar series with the figure behind each percentile. A compare card carries one row per
 * axis with a value per player; a profile card carries one row per axis for its single series.
 */
export function readRadarSeries(card: Card): RadarSeries[] {
  return card.series.flatMap((s, si) => {
    if (typeof s.name !== 'string' || !Array.isArray(s.values)) return [];
    const readouts = card.rows.map((row): string | null => {
      const unit = typeof row.unit === 'string' ? row.unit : '';
      const values = Array.isArray(row.values) ? (row.values as Record<string, unknown>[]) : null;
      const mine = values
        ? (values.find((v) => v.player_id === s.player_id) ?? values[si])
        : card.series.length === 1
          ? row
          : undefined;
      return mine ? readout({ per90: num(mine.per90), total: num(mine.total), unit }) : null;
    });
    return [{ name: s.name, values: s.values.map(num), readouts }];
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
