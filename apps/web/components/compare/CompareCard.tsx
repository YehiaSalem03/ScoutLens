'use client';

import type { Card } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import { CardSlot } from '@/components/cards/CardSlot';
import type { CardState } from '@/hooks/resolveCard';
import { strings } from '@/lib/strings';
import { ContextCard } from './ContextCard';
import { MetricTable } from './MetricTable';
import { ShotMaps } from './ShotMaps';

/**
 * One compare card (same contract as the profile cards: a failed card names itself, offers a
 * retry, and leaves its neighbours alone). The compare card ids have bespoke visuals; a card
 * with no data falls through to the generic empty reason.
 */
function compareVisual(card: Card): ReactNode {
  if (card.id === 'metric_table') return <MetricTable card={card} />;
  if (card.id === 'shot_maps') return <ShotMaps card={card} />;
  if (card.id === 'compare_context') return <ContextCard card={card} />;
  return undefined;
}

export function CompareCard({
  id,
  state,
  onRetry,
}: {
  id: string;
  state: CardState;
  onRetry: () => void;
}) {
  return (
    <CardSlot
      id={id}
      title={strings.compare.cardTitles[id] ?? id}
      state={state}
      onRetry={onRetry}
      visual={compareVisual}
      anchor={false}
      copy={{
        failedTitle: strings.profile.cardFailedTitle,
        missing: strings.profile.cardMissing,
        failedBody: strings.profile.cardFailedBody,
        retry: strings.compare.retry,
      }}
    />
  );
}
