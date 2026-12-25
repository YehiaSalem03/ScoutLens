/**
 * Turns a tool's outcome into the one result shape a turn works with, and into the text the model
 * reads.
 *
 * Design position: the data tools already return rows of figures; a card tool's cards are read
 * into the same rows, so there is one way a model is shown a figure and one way it is checked. The
 * walk over cards is generic, so a new card type needs no new extractor. Every figure carries its
 * citation id (`annotate`); no figure reaches a model without one. Output is capped, and the text
 * says when rows were cut, so a long result never silently loses any.
 */
import { TUNABLES, type Card } from '@scoutlens/shared';
import { CHAT_LIMITS } from '../../limits';
import { annotate } from '../../grounding/cites';
import type { FactRegistry } from '../../grounding/facts';
import { NON_NARRATABLE_TYPES } from '../../narration/card-facts';
import type { ToolOutcome } from '../agent-state';
import { figure, type DataOutcome } from '../data/figures';
import type { ToolResult } from '../results';

/** Points of a season-long line a model is shown, besides its high, low and end. */
const LINE_POINTS = 8;

const LABEL_KEYS = ['label', 'name', 'metric', 'metric_label', 'title', 'key'] as const;
const SKIPPED_NUMBER = /(^|_)(id|x|y|idx|index|minute|rank_of|of|start|end)$/i;
const SKIPPED_TEXT = /(^|_)(id|unit|kind|polarity|colour|color|type)$/i;

/**
 * Every card a tool returns keeps at most `agent.toolMaxCardRows` rows and KPIs, and says so on the
 * card. This is the one place the cap lives: what the model reads and the cards shown to the user
 * both come from the capped outcome, so a tool cannot skip it.
 */
export function capOutcomeRows(outcome: ToolOutcome): ToolOutcome {
  const max = TUNABLES.agent.toolMaxCardRows.value;
  const cards = outcome.cards.map((card) => {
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
  return { ...outcome, cards };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2016-01-06" as "6 January 2016", the form the answer check reads as a date. */
function readable(text: string): string {
  const date = /^(\d{4})-(\d\d)-(\d\d)/.exec(text);
  return date ? `${Number(date[3])} ${MONTHS[Number(date[2]) - 1]} ${date[1]}` : text;
}

function labelOf(record: Record<string, unknown>, fallback: string): string {
  for (const key of LABEL_KEYS) {
    const v = record[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return fallback;
}

/** The figures of a card tool's cards as rows, up to the same totals narration allows. */
function cardData(outcome: ToolOutcome): Record<string, unknown> {
  // A label names whose figure it is; with several entities the row's own label has to.
  const owner = outcome.entities.length === 1 ? (outcome.entities[0]?.name ?? '') : '';
  const rowCap = TUNABLES.ai.agentToolMaxRows.value;
  let figures = 0;

  const figureOf = (
    value: number,
    label: string,
    unit: string,
    percentile?: unknown,
    driver = false,
  ) => {
    if (figures >= TUNABLES.ai.narrationMaxFacts.value) return null;
    figures += 1;
    const named = owner && !label.includes(owner) ? `${owner} ${label}` : label;
    return figure(value, named, unit, {
      percentile: typeof percentile === 'number' ? percentile : null,
      driver,
    });
  };

  const row = (
    record: Record<string, unknown>,
    fallback: string,
    // The bars of the goal difference bridge are the reasons for its total.
    bridge = false,
  ): Record<string, unknown> => {
    const label = labelOf(record, fallback);
    const out: Record<string, unknown> = { label };
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === 'string') {
        if (!SKIPPED_TEXT.test(key) && value !== label) out[key] = readable(value);
        continue;
      }
      if (typeof value !== 'number' || !Number.isFinite(value) || SKIPPED_NUMBER.test(key))
        continue;
      // The percentile of a row's value travels with that value.
      if (key === 'percentile' && typeof record['value'] === 'number') continue;
      const unit =
        key === 'value' && typeof record['unit'] === 'string'
          ? record['unit'].trim()
          : key === 'value' && bridge
            ? 'goals'
            : key.endsWith('percentile')
              ? 'percentile'
              : key.endsWith('_pct')
                ? '%'
                : '';
      const name = key === 'value' ? label : `${label}, ${key.replace(/_/g, ' ')}`;
      out[key] = figureOf(value, name, unit, key === 'value' ? record['percentile'] : null, bridge);
    }
    return out;
  };

  /** A line over the season: its high, its low, its end and an even spread of the rest. */
  const line = (card: Card, name: string, points: readonly unknown[]) => {
    const known = points.flatMap((p, i) => {
      const value = (p as { value?: unknown } | null)?.value;
      return typeof value === 'number' && Number.isFinite(value) ? [{ i, value }] : [];
    });
    const byValue = [...known].sort((a, b) => a.value - b.value);
    const step = Math.max(1, Math.ceil(known.length / LINE_POINTS));
    const keep = new Set([
      byValue[0]?.i,
      byValue.at(-1)?.i,
      known.at(-1)?.i,
      ...known.filter((_, at) => at % step === 0).map((p) => p.i),
    ]);
    return known
      .filter((p) => keep.has(p.i))
      .map((p) => {
        // "M14" is how a chart axis writes it.
        const at = readable(card.labels[p.i] ?? `point ${p.i + 1}`).replace(/^M(\d+)$/, 'match $1');
        const mark = p.i === byValue.at(-1)?.i ? 'high' : p.i === byValue[0]?.i ? 'low' : null;
        return {
          at,
          ...(mark ? { mark } : {}),
          value: figureOf(p.value, `${name}, ${at}`, ''),
        };
      });
  };

  const series = (card: Card) =>
    card.series.slice(0, rowCap).flatMap((s, i) => {
      const name = typeof s['name'] === 'string' ? s['name'] : `series ${i + 1}`;
      if (Array.isArray(s['points'])) return [{ name, points: line(card, name, s['points']) }];
      const values = s['values'];
      if (!Array.isArray(values)) return [];
      const points = values.slice(0, rowCap).flatMap((v: unknown, j) => {
        if (typeof v !== 'number' || !Number.isFinite(v)) return [];
        const at = readable(card.labels[j] ?? `point ${j + 1}`);
        return [{ at, value: figureOf(v, `${name}, ${at}`, '') }];
      });
      return [{ name, points }];
    });

  const wanted = outcome.figureCardIds ? new Set(outcome.figureCardIds) : null;
  const cards = outcome.cards
    .filter((c) => c.has_data && !NON_NARRATABLE_TYPES.has(c.type) && (!wanted || wanted.has(c.id)))
    .map((card) => {
      // "Season 0.72" says nothing without the measure, which only the card's one line names.
      const only = card.series.length === 1 ? card.series[0]?.['name'] : null;
      const seen = new Set<string>();
      const kpis = card.kpis.flatMap((kpi) => {
        const same = `${String(kpi['value'])}|${String(kpi['minutes'])}`;
        // A window over the whole season repeats the season's figure.
        if (typeof only === 'string' && seen.has(same)) return [];
        seen.add(same);
        const label = labelOf(kpi, card.title);
        return [typeof only === 'string' ? { ...kpi, label: `${label} ${only}` } : kpi];
      });
      return { card, kpis };
    })
    .map(({ card, kpis }) => ({
      card: card.title,
      ...(card.subtitle ? { shows: card.subtitle } : {}),
      ...(kpis.length > 0 ? { kpis: kpis.slice(0, rowCap).map((r) => row(r, card.title)) } : {}),
      ...(card.rows.length > 0
        ? {
            rows: card.rows
              .slice(0, rowCap)
              .map((r, i) => row(r, `row ${i + 1}`, card.id === 'gd_bridge')),
          }
        : {}),
      ...(card.series.length > 0 ? { series: series(card) } : {}),
      ...(card.rows.length > rowCap
        ? { cut: `the first ${rowCap} of ${card.rows.length} rows are listed` }
        : {}),
    }));
  return {
    // With no figures to show, the summary is the only place the tool says why.
    ...(cards.length > 0 ? { cards } : { note: outcome.summary }),
    ...(outcome.definitions
      ? { definitions: outcome.definitions.map((d) => ({ term: d.term, meaning: d.text })) }
      : {}),
  };
}

const isData = (outcome: ToolOutcome | DataOutcome): outcome is DataOutcome => 'data' in outcome;

export function toResult(
  handle: string,
  tool: string,
  args: unknown,
  raw: ToolOutcome | DataOutcome,
): ToolResult {
  const shared = { handle, tool, args, title: raw.title, entities: raw.entities };
  if (isData(raw))
    return { ...shared, summary: null, data: raw.data, cards: [], caveats: raw.caveats };
  const outcome = capOutcomeRows(raw);
  return {
    ...shared,
    summary: outcome.summary,
    data: cardData(outcome),
    cards: outcome.cards,
    caveats: outcome.caveats,
  };
}

/** Null keys cost tokens and say nothing. */
function pruned(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(pruned);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, pruned(v)]),
  );
}

/** The longest list in the data, however deep. */
function longestList(value: unknown, best: unknown[] | null = null): unknown[] | null {
  if (value === null || typeof value !== 'object') return best;
  let found = best;
  if (Array.isArray(value) && value.length > (found?.length ?? 1)) found = value;
  for (const child of Object.values(value)) found = longestList(child, found);
  return found;
}

/**
 * One result as the model reads it: JSON with every figure numbered. `ids` adds the ids some tools
 * take as arguments, which only the looking-up model needs.
 */
export function evidenceText(
  result: ToolResult,
  registry: FactRegistry,
  maxChars: number = CHAT_LIMITS.toolResultMaxChars.value,
  ids = false,
): string {
  const data = pruned(result.data) as Record<string, unknown>;
  const names = [...new Set(result.entities.map((e) => e.name))];
  let cut = false;
  for (;;) {
    const head = JSON.stringify({
      result: result.handle,
      title: result.title,
      ...(names.length > 0 ? { names } : {}),
      ...(ids && names.length > 0
        ? { ids: Object.fromEntries(result.entities.map((e) => [e.name, e.id])) }
        : {}),
      ...(cut ? { cut: 'some rows were left out to fit the size limit' } : {}),
    });
    // The writer copies field names into its sentences, so they read as words.
    const body = annotate({ data }, registry, result.handle).replace(
      /"(\w*(?:goals|xg))_(for|against)":/g,
      (_, what: string, side: string) =>
        `"${what}_${side === 'against' ? 'conceded' : what.endsWith('goals') ? 'scored' : 'created'}":`,
    );
    // Names come from the database, but none of them may close the data tag.
    const text = `${head.slice(0, -1)},"data":${body}}`.replace(/</g, '\\u003c');
    const list = text.length > maxChars ? longestList(data) : null;
    if (!list) return text;
    list.pop();
    cut = true;
  }
}
