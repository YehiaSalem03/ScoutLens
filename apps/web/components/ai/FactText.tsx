import { Fragment } from 'react';
import type { NarrationFact } from '@/lib/api';
import { strings } from '@/lib/strings';

/** `{f12}`: the only placeholder shape the API emits (validator rule 3 guarantees every id is known). */
const PLACEHOLDER = /\{(f\d+)\}/g;

/**
 * AI text with each placeholder drawn as a hoverable, focusable evidence link.
 *
 * Design position: the model never typed these figures, so the UI shows where each came from:
 * the value is underlined, its tooltip names the card and field, and it links to that card on the
 * page. The whole text is in `--ai-accent`, which is reserved for model-written text so a reader
 * can always tell computed figures from prose around them (PLAN section 8, theme.css).
 */
export function FactText({
  template,
  facts,
}: {
  template: string;
  facts: readonly NarrationFact[];
}) {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const parts = template.split(PLACEHOLDER);
  return (
    <span className="text-ai-accent" data-testid="ai-text">
      {parts.map((part, i) => {
        // `split` with one capture group alternates text, id, text, id ...
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        const fact = byId.get(part);
        if (!fact) return null;
        const hint = strings.ai.factFrom(fact.field, fact.card_ref ?? 'this');
        const className =
          'underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline focus-visible:outline-2';
        return fact.card_ref ? (
          <a
            key={i}
            href={`#card-${fact.card_ref}`}
            title={hint}
            data-fact-id={fact.id}
            className={className}
          >
            {fact.display}
          </a>
        ) : (
          <span key={i} tabIndex={0} title={hint} data-fact-id={fact.id} className={className}>
            {fact.display}
          </span>
        );
      })}
    </span>
  );
}
