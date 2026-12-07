'use client';

import type { ReactNode } from 'react';
import { ChartCard } from '@/components/cards/ChartCard';
import { CardSkeleton } from '@/components/cards/CardSkeleton';
import type { CardState } from '@/hooks/resolveCard';
import { strings } from '@/lib/strings';
import { FormTrendVisual } from './FormTrend';
import { KeyMetricsVisual } from './KeyMetrics';

/**
 * One profile card in whichever state it is in. Failure is local: the card shows what failed and
 * a retry, and its neighbours keep rendering (PLAN section 8: per-card states). `title` is used
 * before the card exists (loading, failed), so the user always knows which card is in trouble.
 */
export function ProfileCard({
  id,
  title,
  state,
  onRetry,
}: {
  id: string;
  title: string;
  state: CardState;
  onRetry: () => void;
}) {
  let body: ReactNode;
  if (state.state === 'loading') {
    body = <CardSkeleton />;
  } else if (state.state === 'ready') {
    const { card } = state;
    const visual =
      card.id === 'form_trend' && card.has_data ? (
        <FormTrendVisual card={card} />
      ) : card.id === 'key_metrics_table' && card.has_data ? (
        <KeyMetricsVisual card={card} />
      ) : undefined;
    body = <ChartCard card={card} visual={visual} />;
  } else {
    body = (
      <div role="alert" className="rounded-lg border border-negative/50 bg-surface p-4">
        <h2 className="font-medium">{title}</h2>
        <p className="mt-2 font-medium text-negative">{strings.profile.cardFailedTitle}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {state.state === 'missing' ? strings.profile.cardMissing : strings.profile.cardFailedBody}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised"
        >
          {strings.profile.cardRetry}
        </button>
      </div>
    );
  }
  return (
    <div id={`card-${id}`} data-testid={`card-${id}`} data-state={state.state} className="scroll-mt-4">
      {body}
    </div>
  );
}
