'use client';

import type { Card } from '@scoutlens/shared';
import { Suspense, type ReactNode } from 'react';
import { CardCommentary } from '@/components/ai/CardCommentary';
import { strings } from '@/lib/strings';
import { CardErrorBoundary } from './CardErrorBoundary';
import { CardSkeleton } from './CardSkeleton';
import { CardVisual } from './CardVisual';

/**
 * Card chrome: title, subtitle, caveats (limits on the figures, shown apart from the insight),
 * the visual, and the deterministic insight sentence. Wrapped in an error boundary + Suspense so
 * one card's failure or loading never affects its neighbours. `visual` replaces the generic
 * renderer for a card whose row shape only one screen understands (profile form trend).
 */
export function ChartCard({ card, visual }: { card: Card; visual?: ReactNode }) {
  return (
    <section
      aria-labelledby={`card-${card.id}-title`}
      className="rounded-lg border border-line bg-surface p-4"
    >
      <h2 id={`card-${card.id}-title`} className="font-medium">
        {card.title}
      </h2>
      {card.subtitle && <p className="text-sm text-ink-muted">{card.subtitle}</p>}
      <div className="mt-3">
        <CardErrorBoundary cardId={card.id}>
          <Suspense fallback={<CardSkeleton />}>{visual ?? <CardVisual card={card} />}</Suspense>
        </CardErrorBoundary>
      </div>
      <CardCommentary card={card} />
      {card.caveats.length > 0 && (
        <ul aria-label={strings.card.caveatLabel} className="mt-2 text-xs text-ink-muted">
          {card.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
