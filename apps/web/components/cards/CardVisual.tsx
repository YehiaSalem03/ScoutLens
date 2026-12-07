'use client';

import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { EmptyState } from '../ui/EmptyState';
import { BarVisual, KpiVisual, LineVisual, PercentileBarsVisual, TableVisual } from './visuals';

/**
 * The universal card renderer: one switch on `card.type` (PLAN section 4, FE rows). A card with
 * no data shows its `empty_reason`; a type this screen cannot draw says so instead of rendering
 * nothing (the pitch visuals arrive with the pitch library).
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
    default:
      return <EmptyState>{strings.card.unsupported(card.type)}</EmptyState>;
  }
}
