'use client';

import { Fragment, useState } from 'react';
import type { NarrationFact, NarrationResult } from '@/lib/api';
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
 *
 * With `sentences`, each sentence is followed by numbered citation chips, one per fact it cites;
 * hovering or focusing a chip highlights that fact in the text. The number is the fact's position
 * in `facts` (first mention), so the same figure keeps one number across sentences.
 */
export function FactText({
  template,
  facts,
  sentences,
}: {
  template: string;
  facts: readonly NarrationFact[];
  sentences?: NarrationResult['sentences'];
}) {
  const [active, setActive] = useState<string | null>(null);
  const byId = new Map(facts.map((f) => [f.id, f]));

  const renderTemplate = (text: string) =>
    text.split(PLACEHOLDER).map((part, i) => {
      // `split` with one capture group alternates text, id, text, id ...
      if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
      const fact = byId.get(part);
      if (!fact) return null;
      const hint = strings.ai.factFrom(fact.field, fact.card_ref ?? 'this');
      const className = `underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline focus-visible:outline-2 ${
        active === fact.id ? 'rounded-sm bg-ai-accent/15' : ''
      }`;
      const marked = active === fact.id ? { 'data-active': 'true' } : {};
      return fact.card_ref ? (
        <a
          key={i}
          href={`#card-${fact.card_ref}`}
          title={hint}
          data-fact-id={fact.id}
          className={className}
          {...marked}
        >
          {fact.display}
        </a>
      ) : (
        <span
          key={i}
          tabIndex={0}
          title={hint}
          data-fact-id={fact.id}
          className={className}
          {...marked}
        >
          {fact.display}
        </span>
      );
    });

  const withChips = sentences && sentences.length > 0;
  return (
    <span className="text-ai-accent" data-testid="ai-text">
      {withChips
        ? sentences.map((s, i) => (
            <Fragment key={i}>
              {i > 0 && ' '}
              {renderTemplate(s.text)}
              {s.fact_ids.map((id) => {
                const fact = byId.get(id);
                if (!fact) return null;
                const n = facts.findIndex((f) => f.id === id) + 1;
                return (
                  <button
                    key={id}
                    type="button"
                    data-chip-for={id}
                    aria-label={strings.ai.citation(n, fact.display)}
                    className="mx-0.5 inline-block min-w-4 rounded border border-ai-accent px-1 align-super text-[10px] leading-4 focus-visible:outline focus-visible:outline-2"
                    onMouseEnter={() => setActive(id)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(id)}
                    onBlur={() => setActive(null)}
                  >
                    {n}
                  </button>
                );
              })}
            </Fragment>
          ))
        : renderTemplate(template)}
    </span>
  );
}
