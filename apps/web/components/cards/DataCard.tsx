'use client';

import type { Card as CardData } from '@scoutlens/shared';
import { Suspense, type ReactNode } from 'react';
import {
  NOT_NARRATED,
  staticCommentary,
  useCommentary,
  type Commentary,
} from '@/components/ai/CardCommentary';
import { useNarrationScope, type NarrationScope } from '@/components/ai/narration-scope';
import { Card } from '@/components/ui/Card';
import { CARD_TERMS } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { CardErrorBoundary } from './CardErrorBoundary';
import { CardSkeleton } from './CardSkeleton';
import { CardVisual } from './CardVisual';

/**
 * A dashboard card: the one `Card` chrome around the visual, the insight and the caveats.
 * Wrapped in an error boundary + Suspense so one card's failure or loading never affects its
 * neighbours. `visual` replaces the generic renderer for a card whose row shape only one screen
 * understands (profile form trend). Caveats (limits on the figures) sit in the footer, apart
 * from the insight.
 */
function Frame({
  card,
  visual,
  commentary,
}: {
  card: CardData;
  visual?: ReactNode;
  commentary: Commentary;
}) {
  return (
    <Card
      id={`card-${card.id}`}
      title={card.title}
      term={CARD_TERMS[card.id]}
      {...(card.subtitle ? { subtitle: card.subtitle } : {})}
      menu={commentary.menu}
      footer={
        card.caveats.length > 0 ? (
          <ul aria-label={strings.card.caveatLabel}>
            {card.caveats.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        ) : undefined
      }
    >
      {/* Under the header, not at the foot of a long card, so the answer is next to the button. */}
      {commentary.why}
      <CardErrorBoundary cardId={card.id}>
        <Suspense fallback={<CardSkeleton />}>{visual ?? <CardVisual card={card} />}</Suspense>
      </CardErrorBoundary>
      {commentary.insight}
    </Card>
  );
}

function Narrated({
  card,
  visual,
  scope,
}: {
  card: CardData;
  visual?: ReactNode;
  scope: NarrationScope;
}) {
  return <Frame card={card} visual={visual} commentary={useCommentary(card, scope)} />;
}

export function DataCard({ card, visual }: { card: CardData; visual?: ReactNode }) {
  const scope = useNarrationScope();
  if (!scope || NOT_NARRATED.has(card.type) || !card.has_data) {
    return <Frame card={card} visual={visual} commentary={staticCommentary(card)} />;
  }
  return <Narrated card={card} visual={visual} scope={scope} />;
}
