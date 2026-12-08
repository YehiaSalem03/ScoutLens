/**
 * Turns a card's figures into the fact registry a model may cite.
 *
 * Design position: the model never types a number or a name, so every figure it may mention is
 * registered here first, read straight from the card payload (`kpis`, `rows`, `series`). The walk
 * is generic on purpose: cards have heterogeneous row shapes, and a per-card extractor would be
 * one more place for a figure to drift from its source. Each fact names the card and the field it
 * came from, which is what the UI's hover link shows (PLAN section 10: fact registry).
 *
 * Pitch-geometry cards (shot maps, heatmaps, passes) are refused: their rows are coordinates, and
 * a coordinate is not a finding worth narrating.
 */
import { TUNABLES, type Card, type ChartType } from '@scoutlens/shared';
import { FactRegistry } from '../grounding/facts';

/** Card types whose rows are pitch coordinates, not figures. */
export const NON_NARRATABLE_TYPES: ReadonlySet<ChartType> = new Set<ChartType>([
  'shot_map',
  'heatmap',
  'pass_map',
  'pass_network',
  'defensive_map',
  'xg_timeline',
]);

/** Row keys that name the thing a figure belongs to, in preference order. */
const LABEL_KEYS = ['label', 'name', 'metric', 'metric_label', 'title', 'key'] as const;

/** Keys that are identifiers or coordinates, never findings. */
const SKIPPED_KEY = /(^|_)(id|x|y|idx|index|minute|rank_of|of)$/i;

export interface Subject {
  kind: 'player' | 'team';
  id: number;
  name: string;
}

/** One line the prompt shows the model: which placeholder means what. */
export interface FactLine {
  id: string;
  kind: string;
  /** What the figure measures, e.g. "Goals per 90". Never contains a digit the model could copy. */
  label: string;
  display: string;
}

export interface CardFacts {
  registry: FactRegistry;
  lines: FactLine[];
  subjectFactId: string;
  /** True when the card offered no figure at all (an empty or all-text card). */
  noFigures: boolean;
}

/** Formats a figure the way prose would write it; the Corpus check tolerates the rounding. */
export function formatFigure(value: number, key: string): string {
  const rounded = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  return /pct|percent|share/i.test(key) ? `${rounded}%` : rounded;
}

function labelOf(record: Record<string, unknown>, fallback: string): string {
  for (const key of LABEL_KEYS) {
    const v = record[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return fallback;
}

function humanKey(key: string): string {
  return key.replace(/_/g, ' ');
}

/** Registers the subject and every numeric field of the card's kpis, rows and series. */
export function buildCardFacts(card: Card, subject: Subject): CardFacts {
  const registry = new FactRegistry();
  const lines: FactLine[] = [];
  const max = TUNABLES.ai.narrationMaxFacts.value;

  const subjectFact = registry.register({
    kind: subject.kind,
    value: subject.name,
    display: subject.name,
    entityId: String(subject.id),
    evidence: { cardRef: card.id, field: 'subject' },
  });
  lines.push({ id: subjectFact.id, kind: subject.kind, label: `the ${subject.kind} this page is about`, display: subject.name });

  let figures = 0;
  const addRecord = (record: Record<string, unknown>, where: string, fallbackLabel: string): void => {
    const rowLabel = labelOf(record, fallbackLabel);
    for (const [key, value] of Object.entries(record)) {
      if (figures >= max) return;
      if (typeof value !== 'number' || !Number.isFinite(value) || SKIPPED_KEY.test(key)) continue;
      // The unit rides in the display ("0.42 per 90") so the model never has to type a digit to write it.
      const unit = key === 'value' && typeof record['unit'] === 'string' ? record['unit'].trim() : '';
      const display = unit && unit !== '%' ? `${formatFigure(value, key)} ${unit}` : formatFigure(value, key);
      const fact = registry.register({
        kind: 'number',
        value,
        display,
        evidence: { cardRef: card.id, field: `${where}.${key}` },
      });
      if (lines.some((l) => l.id === fact.id)) continue;
      figures += 1;
      // `value` is the headline field of a kpi/row; others are qualified by their key.
      lines.push({
        id: fact.id,
        kind: 'number',
        label: key === 'value' ? rowLabel : `${rowLabel}, ${humanKey(key)}`,
        display,
      });
    }
  };

  const rowCap = TUNABLES.ai.narrationMaxRows.value;
  card.kpis.slice(0, rowCap).forEach((r, i) => addRecord(r, `kpis[${i}]`, card.title));
  card.rows.slice(0, rowCap).forEach((r, i) => addRecord(r, `rows[${i}]`, `row ${i + 1}`));
  card.series.slice(0, rowCap).forEach((s, i) => {
    const name = typeof s['name'] === 'string' ? s['name'] : `series ${i + 1}`;
    const values = s['values'];
    if (Array.isArray(values)) {
      values.slice(0, rowCap).forEach((v, j) => {
        if (typeof v !== 'number' || !Number.isFinite(v) || figures >= max) return;
        const display = formatFigure(v, 'value');
        const fact = registry.register({
          kind: 'number',
          value: v,
          display,
          evidence: { cardRef: card.id, field: `series[${i}].values[${j}]` },
        });
        if (lines.some((l) => l.id === fact.id)) return;
        figures += 1;
        lines.push({ id: fact.id, kind: 'number', label: `${name}, ${card.labels[j] ?? `point ${j + 1}`}`, display });
      });
    }
  });

  return { registry, lines, subjectFactId: subjectFact.id, noFigures: figures === 0 };
}

/** The card payload that counts as evidence for the Corpus gate: figures only, never the registry. */
export function cardEvidence(card: Card): unknown[] {
  return [card.kpis.slice(0, TUNABLES.ai.narrationMaxRows.value), card.rows.slice(0, TUNABLES.ai.narrationMaxRows.value), card.series];
}
