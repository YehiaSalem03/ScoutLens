'use client';

import type { Card as CardData } from '@scoutlens/shared';
import { Download } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import {
  NOT_NARRATED,
  staticCommentary,
  useCommentary,
  type Commentary,
} from '@/components/ai/CardCommentary';
import { askAboutItem } from '@/components/ai/AskAbout';
import type { AskScope } from '@/components/ai/chat-events';
import { useNarrationScope, type NarrationScope } from '@/components/ai/narration-scope';
import { Card } from '@/components/ui/Card';
import type { CardMenuItem } from '@/components/ui/CardMenu';
import { downloadCardImage } from '@/lib/card-image';
import { CARD_TERMS } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { CardErrorBoundary } from './CardErrorBoundary';
import { CardSkeleton } from './CardSkeleton';
import { CardVisual } from './CardVisual';
import { EXTRA_CARD_TERMS, termForLabel } from '@/lib/term-for';

/**
 * A dashboard card: the one `Card` chrome around the visual, the insight and the caveats.
 * Wrapped in an error boundary + Suspense so one card's failure or loading never affects its
 * neighbours. `visual` replaces the generic renderer for a card whose row shape only one screen
 * understands (profile form trend). Caveats (limits on the figures) sit in the footer, apart
 * from the insight.
 */
/** The card's figures as the chat API names them; absent = the page the chat is open on. */
function askScopeOf(scope: NarrationScope | null): AskScope | undefined {
  if (!scope) return undefined;
  const ids = scope.ids
    ?.split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  return {
    view: scope.view,
    id: scope.id,
    ...(scope.comp ? { comp: scope.comp } : {}),
    ...(scope.window === 'last_5' || scope.window === 'last_10' || scope.window === 'season'
      ? { window: scope.window }
      : {}),
    ...(ids && ids.length > 0 ? { ids } : {}),
  };
}

/** The page the card belongs to, as `player-3814`, for the downloaded file's name. */
function entityOf(scope: NarrationScope | null): string | null {
  return scope ? `${scope.view}-${scope.id}` : null;
}

function Frame({
  card,
  visual,
  commentary,
  ask,
  entity,
}: {
  card: CardData;
  visual?: ReactNode;
  commentary: Commentary;
  /** The "Ask Scout Desk about this" menu row; absent for cards shown inside the chat itself. */
  ask?: CardMenuItem;
  entity: string | null;
}) {
  const download: CardMenuItem = {
    key: 'download-image',
    label: strings.cardImage.download,
    icon: <Download aria-hidden="true" className="size-4" />,
    onSelect: (trigger) => {
      const section = trigger.closest('section');
      if (section) void downloadCardImage(section, { cardId: card.id, entity });
    },
  };
  return (
    <Card
      id={`card-${card.id}`}
      title={card.title}
      term={CARD_TERMS[card.id] ?? EXTRA_CARD_TERMS[card.id] ?? termForLabel(card.title)}
      {...(card.subtitle ? { subtitle: card.subtitle } : {})}
      menu={ask ? [...commentary.menu, ask, download] : [...commentary.menu, download]}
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
  ask,
}: {
  card: CardData;
  visual?: ReactNode;
  scope: NarrationScope;
  ask?: CardMenuItem;
}) {
  return (
    <Frame
      card={card}
      visual={visual}
      commentary={useCommentary(card, scope)}
      entity={entityOf(scope)}
      {...(ask ? { ask } : {})}
    />
  );
}

/** `noAsk`: the card is already inside Scout Desk, so it offers no way back into it. */
export function DataCard({
  card,
  visual,
  noAsk,
}: {
  card: CardData;
  visual?: ReactNode;
  noAsk?: boolean;
}) {
  const scope = useNarrationScope();
  const ask = noAsk ? undefined : askAboutItem(card.id, card.title, askScopeOf(scope));
  if (!scope || NOT_NARRATED.has(card.type) || !card.has_data) {
    return (
      <Frame
        card={card}
        visual={visual}
        commentary={staticCommentary(card)}
        entity={entityOf(scope)}
        {...(ask ? { ask } : {})}
      />
    );
  }
  return <Narrated card={card} visual={visual} scope={scope} {...(ask ? { ask } : {})} />;
}
