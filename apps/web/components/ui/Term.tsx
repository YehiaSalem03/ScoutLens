'use client';

import type { ReactNode } from 'react';
import { glossaryEntry } from '@/lib/glossary';
import { termForLabel } from '@/lib/term-for';
import { TermInfo } from './TermHint';

/**
 * A jargon label with its (i): `<Term id="field_tilt">Field tilt</Term>`. The children are the
 * label as the screen words it (the glossary term when omitted); the (i) reads the plain-English
 * entry for `id`. An id with no glossary entry renders the label alone, so a typo degrades to text.
 */
export function Term({ id, children }: { id: string; children?: ReactNode }) {
  const entry = glossaryEntry(id);
  const label = children ?? entry?.term ?? id;
  if (!entry) return <>{label}</>;
  return (
    <>
      {label}
      <TermInfo term={id} />
    </>
  );
}

/** A label that finds its own glossary entry by name, or stays plain when it has none. */
export function TermLabel({ label }: { label: string }) {
  const id = termForLabel(label);
  return id ? <Term id={id}>{label}</Term> : <>{label}</>;
}
