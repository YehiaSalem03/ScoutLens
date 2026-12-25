/**
 * Grounding for the description search: what of a model's (or the rules') answer may reach the
 * filters.
 *
 * Design position: the scout typed the numbers, so only numbers the scout typed can become a
 * filter. A number the model adds on its own ("under 24" is fine, "at least 80th percentile" out of
 * thin air is not) is dropped and listed in the notes. The one exception is a preset's own defaults,
 * which are ScoutLens's published recipe. Metric ids are checked with the same rules as the search
 * endpoint (`parseCriteria`), so a chip can never be one the table would reject.
 */
import {
  archetypeById,
  metricById,
  POSITION_GROUPS,
  TUNABLES,
  type PositionGroupId,
} from '@scoutlens/shared';
import { MAX_CRITERIA, parseCriteria } from '../../search/search.criteria';
import type { ModelIntent, SearchIntentFilters } from './search-intent.schemas';

const WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

/** Every number the text states, as digits or as words ("twenty-three"). Commas in digits are ignored. */
export function numbersIn(text: string): Set<number> {
  const found = new Set<number>();
  for (const m of text.toLowerCase().matchAll(/\d[\d,]*(?:\.\d+)?/g))
    found.add(Number(m[0].replace(/,/g, '')));
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i] as string;
    const n = WORDS[w];
    if (n === undefined) continue;
    found.add(n);
    // "twenty-three" is "twenty" then "three" once the hyphen splits it.
    const next = WORDS[words[i + 1] ?? ''];
    if (n >= 20 && n < 100 && next !== undefined && next < 10) found.add(n + next);
  }
  return found;
}

const EMPTY: SearchIntentFilters = {
  pos: null,
  ageMin: null,
  ageMax: null,
  minMinutes: null,
  archetype: null,
  weights: [],
  min: [],
};

export function emptyFilters(): SearchIntentFilters {
  return { ...EMPTY, weights: [], min: [] };
}

/** Candidate values before grounding: a model's answer or the rules matcher's, in one shape. */
export type RawIntent = Pick<
  ModelIntent,
  'pos' | 'ageMin' | 'ageMax' | 'minMinutes' | 'archetype' | 'weights' | 'min'
>;

export interface GroundedIntent {
  filters: SearchIntentFilters;
  notes: string[];
}

function metricLabel(id: string): string {
  return metricById(id)?.label ?? id;
}

/** True when `parseCriteria` accepts the single `metric_id:n` entry for this position. */
function entryProblem(
  kind: 'weights' | 'min',
  metric_id: string,
  n: number,
  pos: PositionGroupId,
): string | null {
  const { problems } = parseCriteria({ [kind]: `${metric_id}:${n}`, pos });
  return problems[0]?.message ?? null;
}

/**
 * Turns a raw intent into filters: grounds every number in the text or a preset, validates every
 * id, applies a preset's defaults where the text left a gap, and records what was dropped.
 */
export function groundIntent(raw: RawIntent, text: string): GroundedIntent {
  const stated = numbersIn(text);
  const notes: string[] = [];
  const filters = emptyFilters();

  let archetype = raw.archetype ? (archetypeById(raw.archetype) ?? null) : null;
  if (raw.archetype && !archetype)
    notes.push(`"${raw.archetype}" is not a player type ScoutLens has.`);

  const pos = raw.pos && (POSITION_GROUPS as readonly string[]).includes(raw.pos) ? raw.pos : null;
  if (archetype && pos && archetype.position !== pos) {
    notes.push(
      `${archetype.label} is a ${archetype.position} type, but the position asked for is ${pos}, so the type was not applied.`,
    );
    archetype = null;
  }
  filters.pos = pos ?? archetype?.position ?? null;
  filters.archetype = archetype?.id ?? null;

  // Age: "under 24" may become 23 and "over 30" may become 31, so the neighbour on the open side counts.
  if (raw.ageMax !== null) {
    if (stated.has(raw.ageMax) || stated.has(raw.ageMax + 1)) filters.ageMax = raw.ageMax;
    else notes.push(`The maximum age ${raw.ageMax} is not in your description, so it was dropped.`);
  }
  if (raw.ageMin !== null) {
    if (stated.has(raw.ageMin) || stated.has(raw.ageMin - 1)) filters.ageMin = raw.ageMin;
    else notes.push(`The minimum age ${raw.ageMin} is not in your description, so it was dropped.`);
  }
  if (filters.ageMin !== null && filters.ageMax !== null && filters.ageMin > filters.ageMax) {
    notes.push('The ages contradict each other, so both were dropped.');
    filters.ageMin = null;
    filters.ageMax = null;
  }

  if (raw.minMinutes !== null) {
    if (stated.has(raw.minMinutes)) filters.minMinutes = raw.minMinutes;
    else notes.push(`${raw.minMinutes} minutes is not in your description, so it was dropped.`);
  }
  if (filters.minMinutes === null && archetype) filters.minMinutes = archetype.minMinutes;

  // Metrics need a position, because percentiles are within a position group.
  let weights = raw.weights;
  let mins = raw.min;
  if (filters.pos === null && (weights.length > 0 || mins.length > 0)) {
    notes.push('Metrics need a position to be scored against, so they were left out.');
    weights = [];
    mins = [];
  }
  const pos2 = filters.pos;

  if (pos2) {
    const presetWeight = new Map(archetype?.weights.map((w) => [w.metric_id, w.weight]) ?? []);
    const seenWeights = new Set<string>();
    let defaulted = false;
    for (const w of weights) {
      if (seenWeights.has(w.metric_id)) continue;
      seenWeights.add(w.metric_id);
      const problem = entryProblem('weights', w.metric_id, 1, pos2);
      if (problem) {
        notes.push(`${metricLabel(w.metric_id)} was left out: ${problem}`);
        continue;
      }
      // A weight is the scout's if the text states it, ScoutLens's if the preset has the metric.
      let weight: number | undefined = presetWeight.get(w.metric_id);
      if (weight === undefined && stated.has(w.weight)) weight = w.weight;
      if (weight === undefined) {
        weight = TUNABLES.ai.searchIntentDefaultWeight.value;
        defaulted = true;
      }
      if (filters.weights.length >= MAX_CRITERIA) {
        notes.push(`Only the first ${MAX_CRITERIA} metrics were kept.`);
        break;
      }
      filters.weights.push({ metric_id: w.metric_id, weight });
    }
    if (defaulted)
      notes.push(
        `Your description gave no weights, so those metrics count ${TUNABLES.ai.searchIntentDefaultWeight.value} each.`,
      );

    const seenMins = new Set<string>();
    for (const m of mins) {
      if (seenMins.has(m.metric_id)) continue;
      seenMins.add(m.metric_id);
      const problem = entryProblem('min', m.metric_id, 0, pos2);
      if (problem) {
        notes.push(`${metricLabel(m.metric_id)} was left out: ${problem}`);
        continue;
      }
      if (!stated.has(m.min)) {
        notes.push(
          `The ${m.min}th percentile floor on ${metricLabel(m.metric_id)} is not in your description, so it was dropped.`,
        );
        continue;
      }
      if (filters.min.length >= MAX_CRITERIA) break;
      filters.min.push({ metric_id: m.metric_id, min: m.min });
    }

    // A preset fills what the text left empty: its weights and its floors.
    if (archetype && filters.weights.length === 0) {
      filters.weights = archetype.weights.map((w) => ({
        metric_id: w.metric_id,
        weight: w.weight,
      }));
      if (filters.min.length === 0)
        filters.min = archetype.thresholds.map((t) => ({ metric_id: t.metric_id, min: t.min }));
    }
  }
  return { filters, notes };
}
