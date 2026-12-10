/**
 * Step and skew detection over a labelled series.
 *
 * Design position: "unusual" is judged against the series' own typical movement, with a floor
 * so a flat series does not flag noise. A fixed percentage would flag every wobble of a small
 * number and miss a real swing in a big one. Thresholds come from `TUNABLES.anomalies`; the
 * caller passes `minAbs` when the series is not a count (per-90 xG moves by tenths, so the
 * count-shaped default floor of 1 would never fire).
 *
 * Absence is not zero: a `null` value (a match the player missed) breaks the step on both
 * sides instead of being read as 0, which would show every return from injury as a surge.
 */
import { TUNABLES } from '@scoutlens/shared';

export interface Flag {
  label: string;
  value: number;
  previous: number;
  delta: number;
  /** Percent change versus `previous`; for categorical flags, the share of the total. NULL when `previous` is 0. */
  delta_pct: number | null;
  series_name: string;
}

export interface FlagSeriesOptions {
  seriesName?: string;
  /** Smallest absolute step worth flagging; overrides the scale-derived floor. */
  minAbs?: number;
  relativeFactor?: number;
}

export interface FlagCategoricalOptions {
  seriesName?: string;
  dominanceSharePct?: number;
  dominanceRatio?: number;
  relativeFactor?: number;
}

const A = TUNABLES.anomalies;

/** Four decimals keep deltas readable and stable across float noise. */
const DELTA_PLACES = 4;

function round(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round((value + Number.EPSILON) * f) / f;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Smallest step that can matter, from the series' typical magnitude. */
function floorOf(nums: readonly number[]): number {
  const magnitudes = nums.filter((v) => v !== 0).map(Math.abs);
  if (magnitudes.length === 0) return A.defaultFloor.value;
  const typical = median(magnitudes);
  return Math.max(
    A.defaultFloor.value,
    typical * A.scaleFraction.value,
    A.countNoiseFactor.value * Math.sqrt(typical),
  );
}

function thresholdOf(absDeltas: readonly number[], floor: number, relativeFactor: number): number {
  const material = absDeltas.filter((a) => a >= floor);
  if (material.length <= 1) return floor;
  let typical = median(absDeltas);
  if (typical <= 0) typical = median(material);
  return Math.max(floor, typical * relativeFactor);
}

/**
 * Flags the steps between consecutive points that are large against the series' own typical
 * step, biggest first. A step touching a `null` is skipped. Fewer than two usable points: [].
 */
export function flagSeries(
  labels: readonly string[],
  values: readonly (number | null)[],
  options: FlagSeriesOptions = {},
): Flag[] {
  const n = Math.min(labels.length, values.length);
  if (n < 2) return [];
  const relativeFactor = options.relativeFactor ?? A.relativeFactor.value;

  const steps: Flag[] = [];
  const absDeltas: number[] = [];
  for (let i = 1; i < n; i += 1) {
    const prev = values[i - 1];
    const cur = values[i];
    if (prev === null || prev === undefined || cur === null || cur === undefined) continue;
    const delta = cur - prev;
    absDeltas.push(Math.abs(delta));
    steps.push({
      label: String(labels[i]),
      value: cur,
      previous: prev,
      delta: round(delta, DELTA_PLACES),
      delta_pct: prev === 0 ? null : round((100 * delta) / Math.abs(prev), 1),
      series_name: options.seriesName ?? '',
    });
  }
  if (steps.length === 0) return [];

  const present = values.slice(0, n).filter((v): v is number => v !== null && v !== undefined);
  const floor = options.minAbs ?? floorOf(present);
  const threshold = thresholdOf(absDeltas, floor, relativeFactor);
  return steps
    .filter((s) => Math.abs(s.delta) >= threshold)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/**
 * Flags skewed categories: one that dominates the total, and outliers against the median.
 * Used for weak positions, where "one group far below the rest" is the finding.
 */
export function flagCategorical(
  labels: readonly string[],
  values: readonly number[],
  options: FlagCategoricalOptions = {},
): Flag[] {
  const n = Math.min(labels.length, values.length);
  if (n < 2) return [];
  const sharePct = options.dominanceSharePct ?? A.dominanceSharePct.value;
  const ratio = options.dominanceRatio ?? A.dominanceRatio.value;
  const relativeFactor = options.relativeFactor ?? A.relativeFactor.value;
  const seriesName = options.seriesName ?? '';

  const entries = labels
    .slice(0, n)
    .map((label, i) => ({ label: String(label), value: values[i] ?? 0 }));
  const total = entries.reduce((s, e) => s + Math.abs(e.value), 0);
  if (total <= 0) return [];

  const ranked = [...entries].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const flags: Flag[] = [];
  const top = ranked[0]!;
  const secondAbs = Math.abs(ranked[1]!.value);
  const topShare = (100 * Math.abs(top.value)) / total;
  const dominant =
    topShare >= sharePct || (secondAbs > 0 && Math.abs(top.value) >= ratio * secondAbs);
  if (dominant) {
    flags.push({
      label: top.label,
      value: top.value,
      previous: secondAbs,
      delta: round(top.value - secondAbs, DELTA_PLACES),
      delta_pct: round(topShare, 1),
      series_name: seriesName,
    });
  }

  const absValues = entries.map((e) => Math.abs(e.value));
  const medianValue = median(absValues);
  const threshold = Math.max(floorOf(absValues), medianValue * relativeFactor);
  for (const e of ranked) {
    if (dominant && e.label === top.label) continue;
    if (Math.abs(e.value) < threshold) continue;
    flags.push({
      label: e.label,
      value: e.value,
      previous: round(medianValue, DELTA_PLACES),
      delta: round(e.value - medianValue, DELTA_PLACES),
      delta_pct: round((100 * Math.abs(e.value)) / total, 1),
      series_name: seriesName,
    });
  }

  const seen = new Set<string>();
  return flags
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .filter((f) => (seen.has(f.label) ? false : (seen.add(f.label), true)));
}
