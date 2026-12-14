'use client';

import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { glossaryEntry } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { Tooltip } from './Tooltip';

/**
 * A term with a dotted underline and a plain-English tooltip from the glossary. Keyboard users
 * reach it with Tab. A key with no glossary entry renders its children unchanged, so a typo
 * degrades to plain text instead of a broken control.
 */
export function TermHint({ term, children }: { term: string; children?: ReactNode }) {
  const entry = glossaryEntry(term);
  if (!entry) return <>{children ?? term}</>;
  return (
    <Tooltip content={entry.short}>
      <span
        tabIndex={0}
        aria-label={`${typeof children === 'string' ? children : entry.term}. ${strings.ui.termHint(entry.term)}`}
        className="cursor-help underline decoration-chalk-2 decoration-dotted underline-offset-4"
      >
        {children ?? entry.term}
      </span>
    </Tooltip>
  );
}

/**
 * The glossary hint for a card title: a small info icon beside the title, not a dotted underline
 * under it. Same tooltip text and keyboard reach as `TermHint`; a key with no entry renders nothing.
 */
export function TermInfo({ term }: { term: string }) {
  const entry = glossaryEntry(term);
  if (!entry) return null;
  return (
    <Tooltip content={entry.short}>
      <button
        type="button"
        aria-label={strings.ui.termHint(entry.term)}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-chalk-2 hover:text-chalk"
      >
        <Info aria-hidden="true" className="size-4" />
      </button>
    </Tooltip>
  );
}
