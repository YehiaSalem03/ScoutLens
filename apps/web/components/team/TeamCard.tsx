'use client';

import type { ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { CardSkeleton } from '@/components/cards/CardSkeleton';
import { ChartCard } from '@/components/cards/ChartCard';
import type { CardState } from '@/hooks/resolveCard';
import { strings } from '@/lib/strings';

/**
 * One team card in whichever state it is in. Failure is local (PLAN section 8): a failed card
 * names itself and offers a retry while its neighbours keep rendering. `visual` is only called
 * for a card that has data, so an empty card always falls through to the generic EmptyState with
 * the server's `empty_reason`.
 */
export function TeamCard({
  id,
  state,
  onRetry,
  visual,
}: {
  id: string;
  state: CardState;
  onRetry: () => void;
  visual?: (card: Card) => ReactNode;
}) {
  const title = strings.teams.cardTitles[id] ?? id;
  let body: ReactNode;
  if (state.state === 'loading') {
    body = <CardSkeleton />;
  } else if (state.state === 'ready') {
    body = <ChartCard card={state.card} visual={state.card.has_data && visual ? visual(state.card) : undefined} />;
  } else {
    body = (
      <div role="alert" className="rounded-lg border border-negative/50 bg-surface p-4">
        <h2 className="font-medium">{title}</h2>
        <p className="mt-2 font-medium text-negative">{strings.teams.cardFailedTitle}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {state.state === 'missing' ? strings.teams.cardMissing : strings.teams.cardFailedBody}
        </p>
        <button type="button" onClick={onRetry} className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised">
          {strings.teams.cardRetry}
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
