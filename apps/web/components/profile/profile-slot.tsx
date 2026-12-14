'use client';

import dynamic from 'next/dynamic';
import type { Card } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import { CardSkeleton } from '@/components/cards/CardSkeleton';
import type { SlotCopy } from '@/components/cards/CardSlot';
import { strings } from '@/lib/strings';
import { KeyMetricsVisual } from './KeyMetrics';
import { SimilarBench } from './SimilarBench';

/** Recharts is the heaviest dependency and only this card needs it here, so it loads on demand. */
const FormTrendVisual = dynamic(
  () => import('@/components/cards/charts').then((m) => m.FormTrendVisual),
  {
    ssr: false,
    loading: () => <CardSkeleton height={240} />,
  },
);

/** Cards whose row shape only the profile understands get a bespoke visual; the rest use the generic one. */
export function profileVisual(card: Card): ReactNode {
  if (card.id === 'form_trend') return <FormTrendVisual card={card} />;
  if (card.id === 'key_metrics_table') return <KeyMetricsVisual card={card} />;
  if (card.id === 'similar_preview') return <SimilarBench card={card} />;
  return undefined;
}

export const profileSlotCopy: SlotCopy = {
  failedTitle: strings.profile.cardFailedTitle,
  missing: strings.profile.cardMissing,
  failedBody: strings.profile.cardFailedBody,
  retry: strings.profile.cardRetry,
};
