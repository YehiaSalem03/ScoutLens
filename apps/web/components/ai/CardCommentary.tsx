'use client';

import type { Card } from '@scoutlens/shared';
import { useAskWhy, useNarration } from '@/hooks/useCard';
import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { FactText } from './FactText';
import { useNarrationScope } from './narration-scope';

/** Pitch-geometry cards carry coordinates, not findings; the API refuses them, so the client does not ask. */
const NOT_NARRATED = new Set([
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

/**
 * The card's insight line: AI text with evidence links when a model wrote it, otherwise the
 * computed insight, always with a badge saying which. Outside a NarrationScope (screens that do
 * not narrate) it is just the computed insight, so existing screens render exactly as before.
 *
 * Design position: the computed insight is shown the instant the card renders and is only
 * replaced if the narration arrives as AI text. A slow or absent model therefore never delays or
 * blanks the card (non-negotiable 2: degradation is the normal path).
 */
export function CardCommentary({ card }: { card: Card }) {
  const scope = useNarrationScope();
  if (!scope || NOT_NARRATED.has(card.type) || !card.has_data) {
    return card.insight ? <p className="mt-3 text-sm">{card.insight}</p> : null;
  }
  return <ScopedCommentary card={card} scope={scope} />;
}

function ScopedCommentary({
  card,
  scope,
}: {
  card: Card;
  scope: NonNullable<ReturnType<typeof useNarrationScope>>;
}) {
  const { dataVersion, ...cardScope } = scope;
  const narration = useNarration({ scope: cardScope, dataVersion, cardId: card.id, enabled: true });
  const why = useAskWhy({ scope: cardScope, cardId: card.id });
  const result = narration.data;
  const ai = result?.insight_source === 'ai';
  const hint =
    result && !result.available && result.reason
      ? strings.ai.unavailable(result.reason)
      : undefined;

  return (
    <div className="mt-3 space-y-2 text-sm">
      {(card.insight || ai) && (
        <p>
          {ai && result ? (
            <FactText template={result.template} facts={result.facts} />
          ) : (
            card.insight
          )}{' '}
          <AiBadge
            kind={badgeKind(result)}
            {...(ai && result ? { hint: result.insight_basis } : hint ? { hint } : {})}
          />
        </p>
      )}
      <button
        type="button"
        onClick={() => why.mutate(undefined)}
        disabled={why.isPending}
        className="rounded-md border border-line px-2 py-1 text-xs hover:bg-surface-raised disabled:opacity-60"
      >
        {why.isPending ? strings.ai.askWhyBusy : strings.ai.askWhy}
      </button>
      {why.isError && (
        <p role="alert" className="text-xs text-ink-muted">
          {strings.ai.askWhyFailed}
        </p>
      )}
      {why.data && (
        <div
          role="region"
          aria-label={strings.ai.whyLabel}
          className="rounded-md border border-line p-2"
        >
          <p>
            {why.data.insight_source === 'ai' ? (
              <FactText template={why.data.template} facts={why.data.facts} />
            ) : (
              why.data.text
            )}{' '}
            <AiBadge kind={badgeKind(why.data)} hint={why.data.insight_basis} />
          </p>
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
      )}
    </div>
  );
}
