'use client';

import dynamic from 'next/dynamic';
import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { DefensiveMapCard, HeatmapCard, PassMapCard, RadarCard, ShotMapCard } from '../pitch/cards';
import { WaterfallCard } from '../team/Waterfall';
import { EmptyState } from '../ui/EmptyState';
import { CardSkeleton } from './CardSkeleton';
import { KpiVisual, PercentileBarsVisual, TableVisual } from './visuals';

// Recharts is the heaviest dependency; the bar and line cards load it on demand.
const BarVisual = dynamic(() => import('./charts').then((m) => m.BarVisual), {
  ssr: false,
  loading: () => <CardSkeleton height={260} />,
});
const LineVisual = dynamic(() => import('./charts').then((m) => m.LineVisual), {
  ssr: false,
  loading: () => <CardSkeleton height={260} />,
});

/**
 * The universal card renderer: one switch on `card.type` (PLAN section 4, FE rows). A card with
 * no data shows its `empty_reason`; a type this screen cannot draw says so instead of rendering
 * nothing (pass_network and xg_timeline arrive with the screens that use them).
 */
export function CardVisual({ card }: { card: Card }) {
  if (!card.has_data) {
    return <EmptyState>{card.empty_reason ?? strings.card.noData}</EmptyState>;
  }
  switch (card.type) {
    case 'bar':
      return <BarVisual card={card} />;
    case 'line':
      return <LineVisual card={card} />;
    case 'kpi':
      return <KpiVisual card={card} />;
    case 'table':
      return <TableVisual card={card} />;
    case 'percentile_bars':
      return <PercentileBarsVisual card={card} />;
    case 'radar':
      return <RadarCard card={card} />;
    case 'shot_map':
      return <ShotMapCard card={card} />;
    case 'heatmap':
      return <HeatmapCard card={card} />;
    case 'pass_map':
      return <PassMapCard card={card} />;
    case 'defensive_map':
      return <DefensiveMapCard card={card} />;
    case 'waterfall':
      return <WaterfallCard card={card} />;
    default:
      return <EmptyState>{strings.card.unsupported(card.type)}</EmptyState>;
  }
}
