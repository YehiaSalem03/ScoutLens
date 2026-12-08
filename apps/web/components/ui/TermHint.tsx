'use client';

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
        className="cursor-help underline decoration-ink-muted decoration-dotted underline-offset-4"
      >
        {children ?? entry.term}
      </span>
    </Tooltip>
  );
}
