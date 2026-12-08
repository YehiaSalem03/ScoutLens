'use client';

import type { Card as CardData } from '@scoutlens/shared';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import type { CardState } from '@/hooks/resolveCard';
import { CardSkeleton } from './CardSkeleton';
import { DataCard } from './DataCard';

/** The wording of a failed slot; each screen passes its own strings so the copy stays per-screen. */
export interface SlotCopy {
  failedTitle: string;
  missing: string;
  failedBody: string;
  retry: string;
}

/**
 * One card position in whichever state it is in (loading, ready, failed, missing). Failure is
 * local (PLAN section 8): a failed card names itself and offers a retry while its neighbours
 * keep rendering. `visual` is only called for a card that has data, so an empty card always
 * falls through to the generic EmptyState with the server's `empty_reason`. Used by the profile,
 * team and compare screens, so every card slot looks and fails the same way.
 */
export function CardSlot({
  id,
  title,
  state,
  onRetry,
  visual,
  copy,
  anchor = true,
}: {
  id: string;
  title: string;
  state: CardState;
  onRetry: () => void;
  visual?: (card: CardData) => ReactNode;
  copy: SlotCopy;
  /** Anchor id for evidence links (`#card-<id>`), on for every screen except compare. */
  anchor?: boolean;
}) {
  let body: ReactNode;
  if (state.state === 'loading') {
    body = <CardSkeleton />;
  } else if (state.state === 'ready') {
    const { card } = state;
    body = <DataCard card={card} visual={card.has_data && visual ? visual(card) : undefined} />;
  } else {
    body = (
      <Card id={`card-${id}`} title={title}>
        <ErrorState
          title={copy.failedTitle}
          onRetry={onRetry}
          retryLabel={copy.retry}
          className="border-0 bg-transparent p-0"
        >
          {state.state === 'missing' ? copy.missing : copy.failedBody}
        </ErrorState>
      </Card>
    );
  }
  return (
    <div
      {...(anchor ? { id: `card-${id}` } : {})}
      data-testid={`card-${id}`}
      data-state={state.state}
      className="scroll-mt-4"
    >
      {body}
    </div>
  );
}
