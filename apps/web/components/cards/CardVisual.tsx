'use client';

import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import {
  DefensiveMapCard,
  HeatmapCard,
  PassMapCard,
  RadarCard,
  ShotMapCard,
} from '../pitch/cards';
import { WaterfallCard } from '../team/Waterfall';
import { EmptyState } from '../ui/EmptyState';
import { BarVisual, KpiVisual, LineVisual, PercentileBarsVisual, TableVisual } from './visuals';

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
