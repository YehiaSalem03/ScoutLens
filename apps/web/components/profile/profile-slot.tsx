'use client';

import dynamic from 'next/dynamic';
import { METRIC_PANELS, type Card } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import { CardSkeleton } from '@/components/cards/CardSkeleton';
import type { SlotCopy } from '@/components/cards/CardSlot';
import { strings } from '@/lib/strings';
import { KeyMetricsVisual } from './KeyMetrics';
import { MetricPanelVisual } from './MetricPanel';
import { BoardShotMap } from '@/components/pitch/BoardShotMap';
import { readShots } from '@/components/pitch/parse';
import { SimilarBench } from './SimilarBench';
import { TopActionsVisual, VaepVisual } from './Vaep';

/** Recharts is the heaviest dependency and only this card needs it here, so it loads on demand. */
const FormTrendVisual = dynamic(
  () => import('@/components/cards/charts').then((m) => m.FormTrendVisual),
  {
    ssr: false,
    loading: () => <CardSkeleton height={240} />,
  },
);

/** The Pitch maps shots tab: the same chalk map as the hero (non-penalty shots, size is xG). */
function PitchShots({ card, playerName }: { card: Card; playerName: string | undefined }) {
  const shots = readShots(card.rows).filter((s) => !s.penalty);
  return <BoardShotMap shots={shots} playerName={playerName} />;
}

/** Profile panel cards (MetricDef.panel): the card id is the panel id. */
const PANEL_CARD_IDS: ReadonlySet<string> = new Set<string>(METRIC_PANELS);

/** Cards whose row shape only the profile understands get a bespoke visual; the rest use the generic one. */
export function profileVisual(card: Card, playerName?: string): ReactNode {
  if (card.id === 'shot_map') return <PitchShots card={card} playerName={playerName} />;
  if (card.id === 'form_trend') return <FormTrendVisual card={card} />;
  if (card.id === 'key_metrics_table') return <KeyMetricsVisual card={card} />;
  if (PANEL_CARD_IDS.has(card.id)) return <MetricPanelVisual card={card} />;
  if (card.id === 'vaep') return <VaepVisual card={card} />;
  if (card.id === 'top_actions') return <TopActionsVisual card={card} />;
  if (card.id === 'similar_preview') return <SimilarBench card={card} />;
  return undefined;
}

export const profileSlotCopy: SlotCopy = {
  failedTitle: strings.profile.cardFailedTitle,
  missing: strings.profile.cardMissing,
  failedBody: strings.profile.cardFailedBody,
  retry: strings.profile.cardRetry,
};
