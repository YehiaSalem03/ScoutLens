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
import {
  TUNABLES,
  bandOf,
  metricById,
  ordinal,
  trendOf,
  type Band,
  type Card,
  type ChartType,
  type MetricPolarity,
  type Trend,
} from '@scoutlens/shared';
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

/** Keys that are identifiers, coordinates or internal ranking scores, never findings. */
// The interval ends are not registered as facts (a row would add seven figures to a 60-figure budget);
// they reach the narration as the low_sample hedge below.
const SKIPPED_KEY =
  /(^|_)(id|x|y|idx|index|minute|rank_of|of)$|^impact$|^shrunk$|^interval_(lo|hi)$|^percentile_(lo|hi)$/i;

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
  /** How good the figure is against the position group, from the direction-adjusted percentile. */
  band?: Band;
  /** Which way a change moved, already read through the metric's polarity. */
  trend?: Trend;
  /** True when the player has too few minutes for this metric to be reliable. */
  low_sample?: true;
}

/** What a row or kpi tells every figure in it, so a fact carries its band and trend. */
interface RowContext {
  metricId?: string;
  polarity?: MetricPolarity;
  band?: Band;
  lowSample?: boolean;
  /** Trend of the `value` figure (form trend's recent window against the one before). */
  valueTrend?: Trend;
}

/** Keys that describe the sample or the pool, not the metric, so a band does not belong on them. */
const NON_METRIC_KEY = /(^|_)(pool|minutes|size|n)(_|$)/i;

/** True when the row's 80% percentile interval is too wide to place the player in a band. */
function wideInterval(record: Record<string, unknown>): boolean {
  const lo = record['percentile_lo'];
  const hi = record['percentile_hi'];
  return (
    typeof lo === 'number' &&
    typeof hi === 'number' &&
    hi - lo >= TUNABLES.ai.narrationWideIntervalPoints.value
  );
}

function rowContext(record: Record<string, unknown>): RowContext {
  const metricId = typeof record['metric_id'] === 'string' ? record['metric_id'] : undefined;
  // Polarity comes only from the catalog; a polarity written on a row is not trusted.
  const polarity = metricId ? metricById(metricId)?.polarity : undefined;
  const percentile = record['percentile'];
  const band = typeof percentile === 'number' ? bandOf(percentile) : null;
  return {
    ...(metricId ? { metricId } : {}),
    ...(polarity ? { polarity } : {}),
    ...(band ? { band } : {}),
    ...(record['reliable'] === false || record['estimated'] === true || wideInterval(record)
      ? { lowSample: true }
      : {}),
  };
}

/** Form trend: the recent window's per-90 against the window before, as improving or declining. */
function formTrend(card: Card): Trend | undefined {
  if (card.id !== 'form_trend') return undefined;
  const seriesName = card.series[0]?.['name'];
  // Only the xG + xA mode has a direction; defensive volume is neutral (see METRICS.md).
  if (typeof seriesName !== 'string' || !/xG/.test(seriesName)) return undefined;
  const recent = card.kpis.find((k) => k['id'] === 'window')?.['value'];
  const before = card.kpis.find((k) => k['id'] === 'previous_window')?.['value'];
  if (typeof recent !== 'number' || typeof before !== 'number') return undefined;
  return trendOf(recent - before, 'higher_better', before) ?? undefined;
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
  if (/percentile/i.test(key)) return `${ordinal(Math.round(value))} percentile`;
  const whole = /minutes/i.test(key) || Math.abs(value) >= 100;
  const rounded = String(whole ? Math.round(value) : Number(value.toFixed(2)));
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
  lines.push({
    id: subjectFact.id,
    kind: subject.kind,
    label: `the ${subject.kind} this page is about`,
    display: subject.name,
  });

  let figures = 0;
  const addRecord = (
    record: Record<string, unknown>,
    where: string,
    fallbackLabel: string,
    extra: RowContext = {},
  ): void => {
    const rowLabel = labelOf(record, fallbackLabel);
    const row = { ...rowContext(record), ...extra };
    for (const [key, value] of Object.entries(record)) {
      if (figures >= max) return;
      if (typeof value !== 'number' || !Number.isFinite(value) || SKIPPED_KEY.test(key)) continue;
      // The unit rides in the display ("0.42 per 90") so the model never has to type a digit to write it.
      const unit =
        key === 'value' && typeof record['unit'] === 'string' ? record['unit'].trim() : '';
      const display =
        unit && unit !== '%' ? `${formatFigure(value, key)} ${unit}` : formatFigure(value, key);
      const onMetric = !NON_METRIC_KEY.test(key);
      const band = onMetric ? row.band : undefined;
      const trend =
        key === 'value'
          ? row.valueTrend
          : key === 'delta' && row.polarity
            ? (trendOf(value, row.polarity) ?? undefined)
            : undefined;
      // A percentile is already direction-adjusted, so a higher one is always better.
      const polarity = !onMetric
        ? undefined
        : /percentile/i.test(key) && row.polarity
          ? 'higher_better'
          : row.polarity;
      const lowSample = onMetric && row.lowSample ? true : undefined;
      const fact = registry.register({
        kind: 'number',
        value,
        display,
        evidence: { cardRef: card.id, field: `${where}.${key}` },
        ...(onMetric && row.metricId ? { metricId: row.metricId } : {}),
        ...(band ? { band } : {}),
        ...(trend ? { trend } : {}),
        ...(polarity ? { polarity } : {}),
        ...(lowSample ? { lowSample } : {}),
      });
      if (lines.some((l) => l.id === fact.id)) continue;
      figures += 1;
      // `value` is the headline field of a kpi/row; others are qualified by their key.
      lines.push({
        id: fact.id,
        kind: 'number',
        label: key === 'value' ? rowLabel : `${rowLabel}, ${humanKey(key)}`,
        display,
        ...(band ? { band } : {}),
        ...(trend ? { trend } : {}),
        ...(lowSample ? { low_sample: true as const } : {}),
      });
    }
  };

  const rowCap = TUNABLES.ai.narrationMaxRows.value;
  const recentTrend = formTrend(card);
  card.kpis
    .slice(0, rowCap)
    .forEach((r, i) =>
      addRecord(
        r,
        `kpis[${i}]`,
        card.title,
        r['id'] === 'window' && recentTrend ? { valueTrend: recentTrend } : {},
      ),
    );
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
        lines.push({
          id: fact.id,
          kind: 'number',
          label: `${name}, ${card.labels[j] ?? `point ${j + 1}`}`,
          display,
        });
      });
    }
  });

  return { registry, lines, subjectFactId: subjectFact.id, noFigures: figures === 0 };
}

/** The card payload that counts as evidence for the Corpus gate: figures only, never the registry. */
export function cardEvidence(card: Card): unknown[] {
  return [
    card.kpis.slice(0, TUNABLES.ai.narrationMaxRows.value),
    card.rows.slice(0, TUNABLES.ai.narrationMaxRows.value),
    card.series,
  ];
}
