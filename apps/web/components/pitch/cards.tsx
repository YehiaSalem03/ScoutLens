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
import { Radar, type RadarSeries } from './Radar';
import { ShotMap } from './ShotMap';

export function readRadarSeries(card: Card): RadarSeries[] {
  return card.series.flatMap((s) =>
    typeof s.name === 'string' && Array.isArray(s.values)
      ? [{ name: s.name, values: s.values.map((v) => (typeof v === 'number' ? v : null)) }]
      : [],
  );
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
