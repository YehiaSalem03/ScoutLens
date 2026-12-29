/**
 * Similarity maths: cosine over z-scored per-90 vectors, and the explanation of a pair.
 *
 * Which vectors the cosine is taken over: when the build applied the exported noise whitening
 * (python -m ml similarity, 'noise_whitened_cosine'; it finds a player's other half-season more
 * often than the key-metric weighting, see data/ml/reports/similarity) it is the whitened vector
 * with flat weights; otherwise it is the z vector with the key metrics weighted up.
 *
 * Pure functions over plain arrays, so every figure a scout is shown can be
 * checked by hand (3-player vectors in the tests). Cosine compares the SHAPE of two profiles
 * (what the player does more or less than the position's average), not their volume, which is
 * the right question for "who plays like him"; the z-scoring upstream already removes league
 * scale. Weights multiply a dimension on both sides before the cosine, so a heavier dimension
 * moves the angle more. The explanation uses the unweighted z so the numbers shown are the
 * numbers in the profile.
 */
import {
  BALL_SPEED,
  keyMetricIds,
  metricById,
  TUNABLES,
  type PositionGroupId,
} from '@scoutlens/shared';

/** Weight per dimension: key metrics of the group weigh more (tunables.similarity.keyMetricWeight). */
export function dimensionWeights(group: PositionGroupId, dims: readonly string[]): number[] {
  const key = new Set(keyMetricIds(group));
  return dims.map((d) => (key.has(d) ? TUNABLES.similarity.keyMetricWeight.value : 1));
}

/** Weight 1 on every dimension: the cosine of the noise-whitened vectors, whose weighting the whitening already did. */
export function flatWeights(n: number): number[] {
  return Array.from({ length: n }, () => 1);
}

/**
 * Cosine of the weighted vectors, in [-1, 1]. A vector of all zeros (a player exactly at the
 * mean on every dimension) has no direction: the score is 0 rather than NaN, which would
 * serialise to null and sort unpredictably.
 */
export function weightedCosine(
  a: readonly number[],
  b: readonly number[],
  weights: readonly number[],
): number {
  if (a.length !== b.length || a.length !== weights.length) {
    throw new Error(`vector widths differ: ${a.length}, ${b.length}, ${weights.length}`);
  }
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const w = weights[i] as number;
    const x = (a[i] as number) * w;
    const y = (b[i] as number) * w;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  // Clamp: float error can push a self-comparison to 1.0000000000000002.
  return Math.max(-1, Math.min(1, dot / Math.sqrt(na * nb)));
}

export interface DimensionFigure {
  metric_id: string;
  label: string;
  /** z of the player the page is about. */
  z_target: number;
  /** z of the neighbour. */
  z_other: number;
}

export interface Explanation {
  shared_strengths: DimensionFigure[];
  biggest_difference: (DimensionFigure & { higher: 'target' | 'other' }) | null;
}

/** Speed on the ball joins a profile outside the metric catalog (see BALL_SPEED). */
const labelOf = (id: string): string =>
  metricById(id)?.label ?? (id === BALL_SPEED.id ? BALL_SPEED.label : id);

const figure = (
  dims: readonly string[],
  i: number,
  a: readonly number[],
  b: readonly number[],
): DimensionFigure => ({
  metric_id: dims[i] as string,
  label: labelOf(dims[i] as string),
  z_target: a[i] as number,
  z_other: b[i] as number,
});

/**
 * Shared strengths: the dimensions where BOTH players are well above the group (min(z) over
 * `sharedMinZ`), strongest first, at most `sharedCount`. Biggest difference: the dimension with
 * the largest |z_a - z_b|. Ties keep catalog order (stable sort), so output is deterministic.
 */
export function explainPair(
  dims: readonly string[],
  a: readonly number[],
  b: readonly number[],
): Explanation {
  const { sharedMinZ, sharedCount } = TUNABLES.similarity;
  const indices = dims.map((_, i) => i);
  const shared = indices
    .filter((i) => Math.min(a[i] as number, b[i] as number) > sharedMinZ.value)
    .sort(
      (i, j) => Math.min(b[j] as number, a[j] as number) - Math.min(b[i] as number, a[i] as number),
    )
    .slice(0, sharedCount.value)
    .map((i) => figure(dims, i, a, b));
  let best = -1;
  let bestGap = 0;
  for (const i of indices) {
    const gap = Math.abs((a[i] as number) - (b[i] as number));
    if (gap > bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return {
    shared_strengths: shared,
    biggest_difference:
      best < 0
        ? null
        : {
            ...figure(dims, best, a, b),
            higher: (a[best] as number) > (b[best] as number) ? 'target' : 'other',
          },
  };
}

export function roundScore(score: number): number {
  const f = 10 ** TUNABLES.similarity.scorePlaces.value;
  return Math.round(score * f) / f;
}
