/**
 * Turns a tool's outcome into registered facts and the JSON view the model sees.
 *
 * Design position: tools return data AND register facts (PLAN section 4). The model is shown
 * placeholders with labels and displays, plus the entity ids it needs to call the next tool; it is
 * never shown a figure it could type without a placeholder it must copy. The walk over card
 * figures is generic (same shape as narration's) so a new card type needs no new extractor and a
 * figure cannot drift from its source. Rows and output size are capped and the truncation is
 * stated in the view, so a long result never silently loses rows.
 */
import { TUNABLES, type Card } from '@scoutlens/shared';
import {
  NON_NARRATABLE_TYPES,
  cardEvidence,
  formatFigure,
  type FactLine,
} from '../../narration/card-facts';
import type { AgentState, StoredResult, ToolOutcome } from '../agent-state';

const LABEL_KEYS = ['label', 'name', 'metric', 'metric_label', 'title', 'key'] as const;
const SKIPPED_KEY = /(^|_)(id|x|y|idx|index|minute|rank_of|of)$/i;

function labelOf(record: Record<string, unknown>, fallback: string): string {
  for (const key of LABEL_KEYS) {
    const v = record[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return fallback;
}

export interface ModelView {
  handle: string;
  tool: string;
  title: string;
  entities: Array<{ fact: string; kind: string; id: number; descriptor?: string }>;
  facts: FactLine[];
  caveats: string[];
  truncated: Array<{ card_id: string; shown: number; total: number }>;
  cards: Array<{ card_id: string; title: string; has_data: boolean }>;
}

/**
 * Every card a tool returns keeps at most `agent.toolMaxCardRows` rows and KPIs, and says so on the
 * card. This is the one place the cap lives: the model's view, the stored result `emit_chart`
 * draws from and the cards shown to the user all come from the capped outcome, so a tool cannot
 * skip it. `totals` keeps the original row counts for the truncation notes.
 */
export function capOutcomeRows(outcome: ToolOutcome): {
  outcome: ToolOutcome;
  totals: Map<string, number>;
} {
  const max = TUNABLES.agent.toolMaxCardRows.value;
  const totals = new Map<string, number>();
  const cards = outcome.cards.map((card) => {
    totals.set(card.id, card.rows.length);
    if (card.rows.length <= max && card.kpis.length <= max) return card;
    const note =
      card.rows.length > max
        ? `Showing the first ${max} of ${card.rows.length} rows.`
        : `Showing the first ${max} of ${card.kpis.length} figures.`;
    return {
      ...card,
      rows: card.rows.slice(0, max),
      kpis: card.kpis.slice(0, max),
      caveats: [...card.caveats, note],
    };
  });
  return { outcome: { ...outcome, cards }, totals };
}

/** Registers the outcome's entities and figures into `state` and stores it under `handle`. */
export function registerOutcome(
  state: AgentState,
  handle: string,
  tool: string,
  raw: ToolOutcome,
): { stored: StoredResult; view: ModelView } {
  const { registry } = state;
  const { outcome, totals } = capOutcomeRows(raw);
  const lines: FactLine[] = [];
  const entities: ModelView['entities'] = [];
  for (const e of outcome.entities) {
    const fact = registry.register({
      kind: e.kind,
      value: e.name,
      display: e.name,
      entityId: String(e.id),
      evidence: { toolHandle: handle, field: `${e.kind}.name` },
    });
    lines.push({ id: fact.id, kind: e.kind, label: `the ${e.kind} (id below)`, display: e.name });
    entities.push({
      fact: fact.id,
      kind: e.kind,
      id: e.id,
      ...(e.descriptor ? { descriptor: e.descriptor } : {}),
    });
  }

  const evidence: unknown[] = [];
  for (const d of outcome.definitions ?? []) {
    const fact = registry.register({
      kind: 'metric',
      value: d.text,
      display: d.text,
      evidence: { toolHandle: handle, field: `glossary.${d.key}` },
    });
    lines.push({
      id: fact.id,
      kind: 'metric',
      label: `the definition of ${d.term}`,
      display: d.text,
    });
    evidence.push(d.text);
  }

  const rowCap = TUNABLES.ai.agentToolMaxRows.value;
  const maxFacts = TUNABLES.ai.narrationMaxFacts.value;
  const truncated: ModelView['truncated'] = [];
  // The entity names are shown to the model too, so a digit inside a name is evidence, not an invented figure.
  if (outcome.entities.length > 0) evidence.push(outcome.entities.map((e) => e.name));
  let figures = 0;

  const addFigure = (
    card: Card,
    field: string,
    label: string,
    value: number,
    key: string,
    unit: string,
  ): void => {
    if (figures >= maxFacts) return;
    // The unit rides in the display ("0.42 per 90") because "90" is a digit the model may not type.
    const text = formatFigure(value, key);
    const display = unit && unit !== '%' ? `${text} ${unit}` : text;
    const fact = registry.register({
      kind: 'number',
      value,
      display,
      evidence: { toolHandle: handle, cardRef: card.id, field },
    });
    if (lines.some((l) => l.id === fact.id)) return;
    figures += 1;
    lines.push({ id: fact.id, kind: 'number', label, display });
  };

  const addRecord = (
    card: Card,
    record: Record<string, unknown>,
    where: string,
    fallback: string,
  ): void => {
    const rowLabel = labelOf(record, fallback);
    for (const [key, value] of Object.entries(record)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || SKIPPED_KEY.test(key)) continue;
      const unit =
        key === 'value' && typeof record['unit'] === 'string' ? record['unit'].trim() : '';
      addFigure(
        card,
        `${where}.${key}`,
        key === 'value' ? rowLabel : `${rowLabel}, ${key.replace(/_/g, ' ')}`,
        value,
        key,
        unit,
      );
    }
  };

  const figureIds = outcome.figureCardIds ? new Set(outcome.figureCardIds) : null;
  for (const card of outcome.cards) {
    if (!card.has_data || NON_NARRATABLE_TYPES.has(card.type)) continue;
    if (figureIds && !figureIds.has(card.id)) continue;
    const total = totals.get(card.id) ?? card.rows.length;
    if (total > rowCap) truncated.push({ card_id: card.id, shown: rowCap, total });
    card.kpis.slice(0, rowCap).forEach((r, i) => addRecord(card, r, `kpis[${i}]`, card.title));
    card.rows.slice(0, rowCap).forEach((r, i) => addRecord(card, r, `rows[${i}]`, `row ${i + 1}`));
    card.series.slice(0, rowCap).forEach((s, i) => {
      const name = typeof s['name'] === 'string' ? s['name'] : `series ${i + 1}`;
      const values = s['values'];
      if (!Array.isArray(values)) return;
      values.slice(0, rowCap).forEach((v, j) => {
        if (typeof v === 'number' && Number.isFinite(v)) {
          addFigure(
            card,
            `series[${i}].values[${j}]`,
            `${name}, ${card.labels[j] ?? `point ${j + 1}`}`,
            v,
            'value',
            '',
          );
        }
      });
    });
    evidence.push(cardEvidence(card));
  }

  const view: ModelView = {
    handle,
    tool,
    title: outcome.title,
    entities,
    facts: lines,
    caveats: [
      ...outcome.caveats,
      ...truncated.map((t) => `Showing the first ${t.shown} of ${t.total} rows of ${t.card_id}.`),
    ],
    truncated,
    cards: outcome.cards.map((c) => ({ card_id: c.id, title: c.title, has_data: c.has_data })),
  };
  return { stored: { handle, tool, outcome, lines, evidence }, view };
}

const CUT_NOTE = 'The figure list was cut to fit the size limit.';

/** The tool message body: data inside `<data>` (never instructions) and capped in size. */
export function renderForModel(view: ModelView): string {
  const cap = TUNABLES.ai.agentToolOutputMaxChars.value;
  const shrunk: ModelView = { ...view, facts: [...view.facts] };
  const encode = (v: ModelView): string => `<data>\n${JSON.stringify(v)}\n</data>`;
  let text = encode(shrunk);
  while (text.length > cap && shrunk.facts.length > 0) {
    shrunk.facts.pop();
    if (!shrunk.caveats.includes(CUT_NOTE)) shrunk.caveats = [...shrunk.caveats, CUT_NOTE];
    text = encode(shrunk);
  }
  return text;
}
