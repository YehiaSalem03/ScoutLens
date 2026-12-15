/**
 * Parses and checks the scored-search criteria: `weights`, `min` and the `sort=score` rule.
 *
 * Design position: one pure function owns every rule, so the request schema (which turns each
 * problem into a 400 issue) and the service (which reads the parsed lists) can never disagree.
 * Metric ids are checked against the catalog here, which is what keeps client text out of SQL.
 */
import { metricById, type PositionGroupId } from '@scoutlens/shared';

/** At most this many metrics per list. */
export const MAX_CRITERIA = 6;
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 3;
export const MIN_PERCENTILE_MIN = 0;
export const MIN_PERCENTILE_MAX = 99;

export interface WeightCriterion {
  metric_id: string;
  weight: number;
}
export interface ThresholdCriterion {
  metric_id: string;
  min: number;
}
export interface Criteria {
  weights: WeightCriterion[];
  mins: ThresholdCriterion[];
}
export interface CriteriaProblem {
  path: 'weights' | 'min' | 'pos' | 'sort';
  message: string;
}

export interface CriteriaInput {
  weights?: string | undefined;
  min?: string | undefined;
  pos?: PositionGroupId | undefined;
  sort?: string | undefined;
}

const ENTRY = /^([a-z0-9_]+):(\d{1,3})$/;

/** Parses `id:n,id:n`; every malformed entry is reported, not just the first. */
function parseList(
  raw: string,
  path: 'weights' | 'min',
  range: [number, number],
  pos: PositionGroupId | undefined,
  problems: CriteriaProblem[],
): { metric_id: string; n: number }[] {
  const out: { metric_id: string; n: number }[] = [];
  const entries = raw
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '');
  if (entries.length === 0) {
    problems.push({ path, message: `${path} is empty; use metric_id:number pairs.` });
    return out;
  }
  if (entries.length > MAX_CRITERIA)
    problems.push({
      path,
      message: `${path} lists ${entries.length} metrics; the limit is ${MAX_CRITERIA}.`,
    });
  const seen = new Set<string>();
  for (const entry of entries) {
    const m = ENTRY.exec(entry);
    if (!m) {
      problems.push({ path, message: `"${entry}" is not metric_id:number.` });
      continue;
    }
    const metric_id = m[1] as string;
    const n = Number(m[2]);
    const def = metricById(metric_id);
    if (!def) {
      problems.push({ path, message: `Unknown metric "${metric_id}".` });
      continue;
    }
    if (seen.has(metric_id)) {
      problems.push({ path, message: `Metric "${metric_id}" is listed twice.` });
      continue;
    }
    seen.add(metric_id);
    if (def.polarity === 'neutral') {
      problems.push({
        path,
        message: `"${metric_id}" is neutral (no better or worse direction), so it cannot be scored.`,
      });
      continue;
    }
    if (pos && !def.groups.includes(pos)) {
      problems.push({ path, message: `"${metric_id}" is not ranked for position ${pos}.` });
      continue;
    }
    if (n < range[0] || n > range[1]) {
      problems.push({
        path,
        message: `"${metric_id}" has ${n}; allowed values are ${range[0]} to ${range[1]}.`,
      });
      continue;
    }
    out.push({ metric_id, n });
  }
  return out;
}

/** Parsed criteria plus every problem found (empty when the request is valid). */
export function parseCriteria(input: CriteriaInput): {
  criteria: Criteria;
  problems: CriteriaProblem[];
} {
  const problems: CriteriaProblem[] = [];
  const hasWeights = input.weights !== undefined;
  const hasMin = input.min !== undefined;
  if ((hasWeights || hasMin) && !input.pos)
    problems.push({
      path: 'pos',
      message:
        'pos is required when weights or min is given: percentiles are within a position group.',
    });
  const weights = hasWeights
    ? parseList(input.weights as string, 'weights', [WEIGHT_MIN, WEIGHT_MAX], input.pos, problems)
    : [];
  const mins = hasMin
    ? parseList(
        input.min as string,
        'min',
        [MIN_PERCENTILE_MIN, MIN_PERCENTILE_MAX],
        input.pos,
        problems,
      )
    : [];
  if (input.sort === 'score' && !hasWeights)
    problems.push({ path: 'sort', message: 'sort=score needs weights.' });
  return {
    criteria: {
      weights: weights.map((w) => ({ metric_id: w.metric_id, weight: w.n })),
      mins: mins.map((m) => ({ metric_id: m.metric_id, min: m.n })),
    },
    problems,
  };
}
