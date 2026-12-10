/**
 * Bands and trends: the words a model may use about a figure, decided in code.
 *
 * Design position: the model never judges how good a number is or which way it moved. A band comes
 * only from the direction-adjusted percentile (a high percentile always means good, see METRICS.md),
 * and a trend only from a change's sign read through the metric's polarity in `METRICS_CATALOG`.
 * The prompt shows these as fields and the validator (rules 9 and 10) rejects prose that disagrees.
 */
import type { MetricPolarity } from './metrics-catalog';
import { TUNABLES } from './tunables';

export const BANDS = ['excellent', 'good', 'average', 'below_average', 'poor'] as const;
export type Band = (typeof BANDS)[number];

export const TRENDS = ['improving', 'declining', 'stable'] as const;
export type Trend = (typeof TRENDS)[number];

/** Band for a direction-adjusted percentile (0-100); null when there is no percentile. */
export function bandOf(percentile: number | null | undefined): Band | null {
  if (percentile === null || percentile === undefined || !Number.isFinite(percentile)) return null;
  const cuts = TUNABLES.narration.bandCuts.value;
  if (percentile >= cuts.excellent) return 'excellent';
  if (percentile >= cuts.good) return 'good';
  if (percentile >= cuts.average) return 'average';
  if (percentile >= cuts.belowAverage) return 'below_average';
  return 'poor';
}

/**
 * Trend of a change: sign(delta) times polarity. A rise in a `lower_better` metric (fouls) is
 * declining. Neutral or unknown polarity asserts no direction, so it gives null. When `reference`
 * (the earlier value) is given, a change under `narration.stableShare` of it counts as stable.
 */
export function trendOf(
  delta: number | null | undefined,
  polarity: MetricPolarity | null | undefined,
  reference?: number | null,
): Trend | null {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return null;
  if (polarity !== 'higher_better' && polarity !== 'lower_better') return null;
  const floor =
    reference !== null && reference !== undefined && Number.isFinite(reference)
      ? Math.abs(reference) * TUNABLES.narration.stableShare.value
      : 0;
  if (Math.abs(delta) <= floor) return 'stable';
  const better = polarity === 'higher_better' ? delta > 0 : delta < 0;
  return better ? 'improving' : 'declining';
}
