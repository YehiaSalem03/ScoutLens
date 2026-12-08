import type { Card } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import type { SlotCopy } from '@/components/cards/CardSlot';
import { strings } from '@/lib/strings';
import { FormTrendVisual } from './FormTrend';
import { KeyMetricsVisual } from './KeyMetrics';

/** Cards whose row shape only the profile understands get a bespoke visual; the rest use the generic one. */
export function profileVisual(card: Card): ReactNode {
  if (card.id === 'form_trend') return <FormTrendVisual card={card} />;
  if (card.id === 'key_metrics_table') return <KeyMetricsVisual card={card} />;
  return undefined;
}

export const profileSlotCopy: SlotCopy = {
  failedTitle: strings.profile.cardFailedTitle,
  missing: strings.profile.cardMissing,
  failedBody: strings.profile.cardFailedBody,
  retry: strings.profile.cardRetry,
};
