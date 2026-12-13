'use client';

import type { ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import type { CardMenuItem } from '@/components/ui/CardMenu';
import { useAskWhy, useNarration } from '@/hooks/useCard';
import { useSeen } from '@/hooks/useSeen';
import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { ConfidenceBadge } from './ConfidenceBadge';
import { FactText } from './FactText';
import type { NarrationScope } from './narration-scope';
import { SourcesConsidered } from './SourcesConsidered';

/** Pitch-geometry cards carry coordinates, not findings; the API refuses them, so the client does not ask. */
export const NOT_NARRATED = new Set([
  'shot_map',
  'heatmap',
  'pass_map',
  'pass_network',
  'defensive_map',
  'xg_timeline',
]);

function badgeKind(result: NarrationResult | undefined): AiBadgeKind {
  if (result?.insight_source !== 'ai') return 'computed';
  return result.evidenced ? 'evidenced' : 'ai';
}

/** The trust line under model text: the draft label, a confidence warning and the sources list. */
function TrustNotes({ result }: { result: NarrationResult }) {
  const cited = new Set(result.facts.map((f) => f.id));
  return (
    <>
      <p className="mt-1 text-xs text-ink-muted" data-testid="ai-draft-label">
        {strings.ai.draftLabel}
      </p>
      <SourcesConsidered considered={result.considered} citedIds={cited} />
    </>
  );
}

export interface Commentary {
  /** The insight line (computed or AI), shown under the visual. */
  insight: ReactNode;
  /** The "Ask why" answer region, once asked. */
  why: ReactNode;
  /** Header-menu rows: Ask why, and where the text came from. */
  menu: CardMenuItem[];
}

/** What the header menu says about the text's source, so "Computed" is one click away, not on every card. */
function sourceItem(kind: AiBadgeKind, hint?: string): CardMenuItem {
  const M = strings.ui.cardMenu;
  return kind === 'computed'
    ? { key: 'source', label: M.computedTitle, description: hint ?? M.computedBody }
    : { key: 'source', label: M.aiTitle, description: hint ?? M.aiBody };
}

/** The insight of a card outside a NarrationScope (screens that do not narrate): computed text only. */
export function staticCommentary(card: Card): Commentary {
  return {
    insight: card.insight ? <p className="mt-3 text-sm">{card.insight}</p> : null,
    why: null,
    menu: card.insight ? [sourceItem('computed')] : [],
  };
}

/**
 * The card's insight line: AI text with evidence links when a model wrote it, otherwise the
 * computed insight. The AI badge shows only when a model actually wrote the text; "Ask why" and
 * the computed/AI source note live in the card's header menu.
 *
 * Design position: the computed insight is shown the instant the card renders and is only
 * replaced if the narration arrives as AI text. A slow or absent model therefore never delays or
 * blanks the card (non-negotiable 2: degradation is the normal path). Narration is requested only
 * once the card is near the viewport.
 */
export function useCommentary(card: Card, scope: NarrationScope): Commentary {
  const { dataVersion, ...cardScope } = scope;
  const narration = useNarration({
    scope: cardScope,
    dataVersion,
    cardId: card.id,
    enabled: useSeen(`card-${card.id}`),
  });
  const why = useAskWhy({ scope: cardScope, cardId: card.id });
  const result = narration.data;
  const ai = result?.insight_source === 'ai';
  const hint =
    result && !result.available && result.reason
      ? strings.ai.unavailable(result.reason)
      : undefined;
  const kind = badgeKind(result);

  const insight =
    card.insight || ai ? (
      <div className="mt-3 text-sm">
        <p>
          {ai && result ? (
            <FactText
              template={result.template}
              facts={result.facts}
              sentences={result.sentences}
            />
          ) : (
            card.insight
          )}{' '}
          {ai && <AiBadge kind={kind} {...(result ? { hint: result.insight_basis } : {})} />}
          {result && (ai || result.confidence === 'low_sample') && (
            <>
              {' '}
              <ConfidenceBadge confidence={result.confidence} reason={result.confidence_reason} />
            </>
          )}
        </p>
        {ai && result && <TrustNotes result={result} />}
      </div>
    ) : null;

  const answer = why.data && (
    <div
      role="region"
      aria-label={strings.ai.whyLabel}
      className="mt-3 rounded-md border border-line p-2 text-sm"
    >
      <p>
        {why.data.insight_source === 'ai' ? (
          <FactText
            template={why.data.template}
            facts={why.data.facts}
            sentences={why.data.sentences}
          />
        ) : (
          why.data.text
        )}{' '}
        {why.data.insight_source === 'ai' && (
          <AiBadge kind={badgeKind(why.data)} hint={why.data.insight_basis} />
        )}
        {(why.data.insight_source === 'ai' || why.data.confidence === 'low_sample') && (
          <>
            {' '}
            <ConfidenceBadge confidence={why.data.confidence} reason={why.data.confidence_reason} />
          </>
        )}
      </p>
      {why.data.insight_source === 'ai' && <TrustNotes result={why.data} />}
      {why.data.caveats.some((c) => !card.caveats.includes(c)) && (
        <ul className="mt-1 text-xs text-ink-muted">
          {why.data.caveats
            .filter((c) => !card.caveats.includes(c))
            .map((c) => (
              <li key={c}>{c}</li>
            ))}
        </ul>
      )}
    </div>
  );

  return {
    insight,
    why: (
      <>
        {why.isError && (
          <p role="alert" className="mt-2 text-xs text-ink-muted">
            {strings.ai.askWhyFailed}
          </p>
        )}
        {answer}
      </>
    ),
    menu: [
      {
        key: 'why',
        label: why.isPending ? strings.ai.askWhyBusy : strings.ai.askWhy,
        disabled: why.isPending,
        onSelect: () => why.mutate(undefined),
      },
      sourceItem(kind, ai && result ? result.insight_basis : hint),
    ],
  };
}
