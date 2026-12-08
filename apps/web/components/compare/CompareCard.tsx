'use client';

import type { ReactNode } from 'react';
import { CardSkeleton } from '@/components/cards/CardSkeleton';
import { CardVisual } from '@/components/cards/CardVisual';
import { ChartCard } from '@/components/cards/ChartCard';
import type { CardState } from '@/hooks/resolveCard';
import { strings } from '@/lib/strings';
import { MetricTable } from './MetricTable';
import { ShotMaps } from './ShotMaps';

/**
 * One compare card in whichever state it is in (same contract as the profile cards: a failed
 * card names itself, offers a retry, and leaves its neighbours alone). The three compare card
 * ids have bespoke visuals; a card with no data falls through to CardVisual's empty reason.
 */
export function CompareCard({
  id,
  state,
  onRetry,
}: {
  id: string;
  state: CardState;
  onRetry: () => void;
}) {
  const title = strings.compare.cardTitles[id] ?? id;
  let body: ReactNode;
  if (state.state === 'loading') {
    body = <CardSkeleton />;
  } else if (state.state === 'ready') {
    const { card } = state;
    const visual = !card.has_data
      ? undefined
      : card.id === 'metric_table'
        ? <MetricTable card={card} />
        : card.id === 'shot_maps'
          ? <ShotMaps card={card} />
          : undefined;
    body = <ChartCard card={card} visual={visual ?? <CardVisual card={card} />} />;
  } else {
    body = (
      <div role="alert" className="rounded-lg border border-negative/50 bg-surface p-4">
        <h2 className="font-medium">{title}</h2>
        <p className="mt-2 font-medium text-negative">{strings.profile.cardFailedTitle}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {state.state === 'missing' ? strings.profile.cardMissing : strings.profile.cardFailedBody}
        </p>
        <button type="button" onClick={onRetry} className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised">
          {strings.compare.retry}
        </button>
      </div>
    );
  }
  return (
    <div data-testid={`card-${id}`} data-state={state.state}>
      {body}
    </div>
  );
}
