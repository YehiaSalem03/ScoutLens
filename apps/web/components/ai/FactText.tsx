'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { NarrationFact, NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';

/** A chat fact can name a player or team; `entity_id` says which. */
type Fact = NarrationFact & { entity_id?: string | undefined };

/** The page of the player or team a name stands for, or null for any other fact. */
function entityHref(fact: Fact): string | null {
  if (!fact.entity_id || (fact.kind !== 'player' && fact.kind !== 'team')) return null;
  return `/${fact.kind}s/${encodeURIComponent(fact.entity_id)}`;
}

/** `{f12}`: the only placeholder shape the API emits (validator rule 3 guarantees every id is known). */
const PLACEHOLDER = /\{(f\d+)\}/g;

/**
 * AI text with each placeholder drawn as a hoverable, focusable evidence link.
 *
 * Design position: the model never typed these figures, so the UI shows where each came from:
 * the value is underlined, its tooltip names the card and field, and it links to that card on the
 * page. A player or team name links to its page, solid-underlined so it reads as a link and not
 * as a figure. The text is in `chalk-2` unless the caller gives a `className`, and line breaks in
 * the template are kept.
 *
 * With `sentences`, each sentence is followed by numbered citation chips, one per fact it cites;
 * hovering or focusing a chip highlights that fact in the text. The number is the fact's position
 * in `facts` (first mention), so the same figure keeps one number across sentences.
 */
export function FactText({
  template,
  facts,
  sentences,
  className: tone = 'text-chalk-2',
}: {
  template: string;
  facts: readonly Fact[];
  sentences?: NarrationResult['sentences'];
  /** Text colour of the prose around the figures. */
  className?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const byId = new Map(facts.map((f) => [f.id, f]));

  const renderTemplate = (text: string) =>
    text.split(PLACEHOLDER).map((part, i) => {
      // `split` with one capture group alternates text, id, text, id ...
      if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
      const fact = byId.get(part);
      if (!fact) return null;
      const href = entityHref(fact);
      if (href)
        return (
          <Link
            key={i}
            href={href}
            data-fact-id={fact.id}
            className="text-chalk underline underline-offset-2 hover:no-underline"
          >
            {fact.display}
          </Link>
        );
      const hint = fact.card_ref
        ? strings.ai.factFrom(fact.field, fact.card_ref)
        : // A chat figure has no card; its field starts with the tool call's handle.
          strings.chat.factSource(fact.field.replace(/^(?:q\d+|data) \/ /, ''));
      const className = `underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline focus-visible:outline-2 ${
        active === fact.id ? 'rounded-sm bg-chalk-2/15' : ''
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
    <span className={`whitespace-pre-line ${tone}`} data-testid="ai-text">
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
                    className="mx-0.5 inline-block min-w-4 rounded border border-chalk-2 px-1 align-super text-[10px] leading-4 focus-visible:outline focus-visible:outline-2"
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
