'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { useDemo } from '@/components/demo/demo-store';
import type { CardMenuItem } from '@/components/ui/CardMenu';
import { useAskWhy, useNarration } from '@/hooks/useCard';
import { useSeen } from '@/hooks/useSeen';
import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { limitMessage } from './api-message';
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
      <p className="mt-1 text-sm text-chalk-2" data-testid="ai-draft-label">
        {strings.ai.draftLabel}
      </p>
      <SourcesConsidered considered={result.considered} citedIds={cited} />
    </>
  );
}

export interface Commentary {
  /** The insight line (computed or AI), shown under the visual. */
  insight: ReactNode;
  /** The "Ask why" loading line, answer or failure; rendered directly under the card header. */
  why: ReactNode;
  /** Header-menu rows: Ask why, and the computed-text note. */
  menu: CardMenuItem[];
}

/**
 * What the header menu says about the text's source. Only the computed case lives here ("no model
 * wrote this", one click away so it is not on every card); the "written by AI" note sits under the
 * AI text it describes, never in the menu.
 */
function sourceItems(kind: AiBadgeKind, hint?: string): CardMenuItem[] {
  const M = strings.ui.cardMenu;
  return kind === 'computed'
    ? [{ key: 'source', label: M.computedTitle, description: hint ?? M.computedBody }]
    : [];
}

/** The note under an Ask why answer: who wrote it, and why it is computed text when it is. */
function WhySource({ result }: { result: NarrationResult }) {
  const M = strings.ui.cardMenu;
  const ai = result.insight_source === 'ai';
  return (
    <p className="mt-2 text-sm text-chalk-2" data-testid="why-source">
      {ai ? M.aiBody : M.computedBody}
      {!ai && ` ${result.available ? strings.ai.whyRejected : strings.ai.whyAiOff}`}
      {!ai && !result.available && result.reason && (
        <span className="mt-1 block">{result.reason}</span>
      )}
    </p>
  );
}

/**
 * The Ask why answer. It mounts only when the answer exists, so moving focus on mount is the
 * whole job: the region takes focus (tabIndex -1) and scrolls into view, because the button that
 * asked can be far above the answer on a long card.
 */
function WhyAnswer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label={strings.ai.whyLabel}
      className="mb-3 rounded-md border border-line p-2 text-sm"
    >
      {children}
    </div>
  );
}

/** The insight of a card outside a NarrationScope (screens that do not narrate): computed text only. */
export function staticCommentary(card: Card): Commentary {
  return {
    insight: card.insight ? <p className="mt-3 text-sm">{card.insight}</p> : null,
    why: null,
    menu: card.insight ? sourceItems('computed') : [],
  };
}

/**
 * The card's insight line: AI text with evidence links when a model wrote it, otherwise the
 * computed insight. The AI badge shows only when a model actually wrote the text; "Ask why" and
 * the computed/AI source note live in the card's header menu.
 *
 * The computed insight is shown the instant the card renders and is only
 * replaced if the narration arrives as AI text. A slow or absent model therefore never delays or
 * blanks the card (degradation is the normal path). Narration is requested only
 * once the card is near the viewport, and never during the demo: a slow model's requests would hold
 * up the answer the visitor asks for, and spend the day's free calls on cards nobody stops to read.
 */
export function useCommentary(card: Card, scope: NarrationScope): Commentary {
  const { dataVersion, ...cardScope } = scope;
  const seen = useSeen(`card-${card.id}`);
  const demo = useDemo() !== null;
  const narration = useNarration({
    scope: cardScope,
    dataVersion,
    cardId: card.id,
    enabled: seen && !demo,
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

  const answer = !why.isPending && why.data && (
    <WhyAnswer>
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
      <WhySource result={why.data} />
      {why.data.caveats.some((c) => !card.caveats.includes(c)) && (
        <ul className="mt-1 text-sm text-chalk-2">
          {why.data.caveats
            .filter((c) => !card.caveats.includes(c))
            .map((c) => (
              <li key={c}>{c}</li>
            ))}
        </ul>
      )}
    </WhyAnswer>
  );

  return {
    insight,
    why: (
      <>
        {why.isPending && (
          <p role="status" className="mb-3 text-sm text-chalk-2">
            {strings.ai.askWhyLoading}
          </p>
        )}
        {why.isError && (
          <p role="alert" className="mb-3 text-sm text-chalk-2">
            {limitMessage(why.error) ?? strings.ai.askWhyFailed}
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
      ...sourceItems(kind, ai && result ? result.insight_basis : hint),
    ],
  };
}
