/**
 * Evidence for "Ask why": what moved on a card and which named contributors explain it.
 *
 * Design position: "why" is answered from figures already on the card, never from the model's
 * general knowledge. Contributors come from the card's own structure: a waterfall's deltas, or the
 * ranked rows of any other card. Each becomes a `cause` fact so a causal sentence has something
 * legitimate to cite (validator rule 5). When the contributors explain under half of a swing the
 * pack says so in a caveat, kept apart from the answer (a caveat is not an insight).
 *
 * The deterministic template here is also the fallback: when the model is off or rejected, the
 * user still gets "the largest contributors were ..." built from the same facts.
 */
import { TUNABLES, bandOf, type Band, type Card } from '@scoutlens/shared';
import { flagSeries } from '../../analytics/anomalies/anomalies';
import {
  buildEvidencePack,
  type Contributor,
  type EvidencePack,
} from '../../analytics/evidence/evidence';
import type { FactRegistry } from '../grounding/facts';
import { NON_NARRATABLE_TYPES, formatFigure } from './card-facts';

/** Contributors named in an answer; more reads as a list, not an explanation. */
const MAX_CAUSES = 3;
/** Row fields that carry the figure a row is ranked by, in preference order. */
const VALUE_KEYS = [
  'percentile',
  'weighted_percentile',
  'value',
  'delta',
  'xpts',
  'points_left',
] as const;

export interface WhyEvidence {
  pack: EvidencePack | null;
  /** Prompt lines describing the pack (labels and placeholder ids, no digits typed by us). */
  notes: string[];
  /** Deterministic answer, already rendered. */
  template: string;
  /** Payloads to add to the Corpus gate's evidence. */
  corpus: unknown[];
}

interface RowRef {
  label: string;
  value: number;
  field: string;
  /** Band of the row's percentile, when the figure ranking the row is one. */
  band?: Band;
}

function rowsOf(card: Card): RowRef[] {
  const out: RowRef[] = [];
  card.rows.forEach((row, i) => {
    const label = ['label', 'name', 'metric', 'key']
      .map((k) => row[k])
      .find((v) => typeof v === 'string');
    if (typeof label !== 'string') return;
    // Totals restate the sum of their parts; naming one as a contributor would double count.
    if (row['kind'] === 'total') return;
    const key = VALUE_KEYS.find(
      (k) => typeof row[k] === 'number' && Number.isFinite(row[k] as number),
    );
    if (!key) return;
    const band = key === 'percentile' ? bandOf(row[key] as number) : null;
    out.push({
      label,
      value: row[key] as number,
      field: `rows[${i}].${key}`,
      ...(band ? { band } : {}),
    });
  });
  return out;
}

function signed(value: number, key: string): string {
  const text = formatFigure(Math.abs(value), key);
  return value < 0 ? `-${text}` : `+${text}`;
}

function seriesFlags(card: Card) {
  const first = card.series[0];
  if (!first) return [];
  const points = Array.isArray(first['points'])
    ? (first['points'] as Record<string, unknown>[])
    : null;
  const values = points
    ? points.map((p) => (typeof p['value'] === 'number' ? (p['value'] as number) : null))
    : Array.isArray(first['values'])
      ? (first['values'] as unknown[]).map((v) => (typeof v === 'number' ? v : null))
      : [];
  const magnitudes = values
    .filter((v): v is number => v !== null && v !== 0)
    .map(Math.abs)
    .sort((a, b) => a - b);
  const typical = magnitudes[Math.floor(magnitudes.length / 2)] ?? 0;
  return flagSeries(card.labels, values, {
    seriesName: typeof first['name'] === 'string' ? first['name'] : card.title,
    // The unit of a card series is unknown here, so the floor scales with the series itself.
    minAbs: typical * TUNABLES.ai.whyStepMinShare.value,
  });
}

/** Builds the evidence pack, registers each contributor as a `cause` fact, and writes the fallback answer. */
export function buildWhyEvidence(
  card: Card,
  subjectFactId: string,
  registry: FactRegistry,
): WhyEvidence {
  if (NON_NARRATABLE_TYPES.has(card.type) || !card.has_data) {
    return {
      pack: null,
      notes: [],
      template: card.insight || 'This card has no figures to explain.',
      corpus: [],
    };
  }

  const rows = rowsOf(card);
  const isBridge = card.type === 'waterfall';
  const flagged = card.type === 'line' ? seriesFlags(card) : [];
  const ranked = [...rows].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const contributors: Contributor[] = ranked.map((r) => ({ name: r.label, delta: r.value }));
  const swing = isBridge
    ? contributors.reduce((s, c) => s + c.delta, 0)
    : contributors.reduce((s, c) => s + Math.abs(c.delta), 0);
  const pack = buildEvidencePack({
    flagged,
    contributors: isBridge
      ? contributors
      : contributors.map((c) => ({ ...c, delta: Math.abs(c.delta) })),
    swing,
    basis: isBridge
      ? `The contributors to the "${card.title}" bridge, taken from the card rows.`
      : `The largest figures on the "${card.title}" card, ranked by size.`,
  });

  const notes: string[] = [];
  const named: string[] = [];
  const subjectName = registry.get(subjectFactId)?.display ?? '';
  ranked.slice(0, MAX_CAUSES).forEach((r) => {
    const display = `${r.label} (${isBridge ? signed(r.value, r.field) : formatFigure(r.value, r.field)})`;
    const fact = registry.register({
      kind: 'cause',
      value: r.value,
      display,
      evidence: { cardRef: card.id, field: r.field },
      ...(r.band ? { band: r.band } : {}),
    });
    named.push(display);
    const bandNote = r.band ? ` Its band is ${r.band.replace('_', ' ')}.` : '';
    notes.push(
      `{${fact.id}} is a cause: ${r.label}, ${isBridge ? 'a signed contribution' : 'one of the largest figures'}.${bandNote}`,
    );
  });
  const top = flagged[0];
  if (top) {
    notes.push(
      `The largest step in the series is at "${top.label}", moving from ${formatFigure(top.previous, 'value')} to ${formatFigure(top.value, 'value')}.`,
    );
  }

  const parts: string[] = [];
  if (named.length > 0) {
    const list =
      named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0];
    parts.push(
      `On the "${card.title}" card for ${subjectName}, the largest contributors were ${list}.`,
    );
  }
  if (top) {
    parts.push(
      `The biggest step in the series is at ${top.label}, from ${formatFigure(top.previous, 'value')} to ${formatFigure(top.value, 'value')}.`,
    );
  }
  const template =
    parts.length > 0
      ? parts.join(' ')
      : card.insight || 'The card does not hold enough figures to say why.';

  return { pack, notes, template, corpus: [pack.causes, pack.flagged] };
}
