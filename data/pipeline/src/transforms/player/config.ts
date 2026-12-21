/**
 * Thresholds the player transforms read, taken from the shared tunables.
 *
 * Design position: the pipeline runs under plain Node, which cannot resolve the shared
 * package's extensionless imports, so it imports the two import-free source files
 * (tunables, metrics-catalog) by relative path. That keeps one source of truth for every
 * threshold; the Docker image must copy packages/shared/src/{tunables,metrics-catalog}.ts.
 */
import { TUNABLES } from '../../../../../packages/shared/src/tunables.ts';

export interface PlayerMetricConfig {
  /** Minutes before per-90 figures and percentiles are published, by competition kind. */
  minMinutesLeague: number;
  minMinutesTournament: number;
  /** Position-group pool below which a percentile is NULL. */
  minPoolSize: number;
  /** Attempts a rate metric needs, keyed by metric id. */
  minRateAttempts: Record<string, number>;
  /** Wyscout progressive thresholds in YARDS (metres x yardsPerMetre). */
  progressiveYards: { own: number; cross: number; opp: number };
  /** Heatmap bin edge in yards. */
  binYards: number;
  /** Split-half reliability: minutes per half, target r and the smallest pool a correlation is reported for. */
  reliability: { minHalfMinutes: number; targetR: number; minPlayers: number };
  /** Minutes before a player gets an empirical-Bayes estimate and interval. */
  shrinkageMinMinutes: number;
  /** Sigmoid of the possession adjustment (tackles and interceptions). */
  possessionAdjustment: { centre: number; slope: number };
}

export function defaultPlayerMetricConfig(): PlayerMetricConfig {
  const t = TUNABLES;
  const yards = t.progressive.yardsPerMetre.value;
  return {
    minMinutesLeague: t.metrics.minMinutesLeague.value,
    minMinutesTournament: t.metrics.minMinutesTournament.value,
    minPoolSize: t.metrics.minPoolSize.value,
    minRateAttempts: { ...t.metrics.minRateAttempts.value },
    progressiveYards: {
      own: t.progressive.ownHalfMetres.value * yards,
      cross: t.progressive.crossHalvesMetres.value * yards,
      opp: t.progressive.oppHalfMetres.value * yards,
    },
    binYards: t.heatmap.binYards.value,
    reliability: {
      minHalfMinutes: t.reliability.minHalfMinutes.value,
      targetR: t.reliability.targetR.value,
      minPlayers: t.reliability.minPlayers.value,
    },
    shrinkageMinMinutes: t.shrinkage.minMinutes.value,
    possessionAdjustment: { ...t.metrics.possessionAdjustment.value },
  };
}
