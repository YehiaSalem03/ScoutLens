import type { Card } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import type { SlotCopy } from '@/components/cards/CardSlot';
import { TableVisual } from '@/components/cards/visuals';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { FormTrendVisual } from './FormTrend';
import { KeyMetricsVisual } from './KeyMetrics';

/** Cards whose row shape only the profile understands get a bespoke visual; the rest use the generic one. */
export function profileVisual(card: Card): ReactNode {
  if (card.id === 'form_trend') return <FormTrendVisual card={card} />;
  if (card.id === 'key_metrics_table') return <KeyMetricsVisual card={card} />;
  if (card.id === 'similar_preview') return <TableVisual card={withDisplayNames(card)} />;
  return undefined;
}

/** The similar-players rows carry the legal name and a nullable nickname; show what people call them. */
function withDisplayNames(card: Card): Card {
  return {
    ...card,
    rows: card.rows.map((r) =>
      typeof r.name === 'string'
        ? { ...r, name: displayName({ name: r.name, nickname: r.nickname as string | null }) }
        : r,
    ),
  };
}

export const profileSlotCopy: SlotCopy = {
  failedTitle: strings.profile.cardFailedTitle,
  missing: strings.profile.cardMissing,
  failedBody: strings.profile.cardFailedBody,
  retry: strings.profile.cardRetry,
};
