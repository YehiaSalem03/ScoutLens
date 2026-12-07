/**
 * Thresholds the team transforms read, taken from the shared tunables.
 *
 * Design position: same as the player config. Node cannot resolve the shared package's
 * extensionless imports, so the import-free tunables file is imported by relative path
 * (the Docker image must copy packages/shared/src/{tunables,metrics-catalog}.ts).
 */
import { TUNABLES } from '../../../../../packages/shared/src/tunables.ts';

export interface TeamMetricConfig {
  /** Opponent passes count toward PPDA at or below this x in THEIR frame (yards). */
  ppdaZoneMaxX: number;
  /** Passes at or beyond this x in the acting team's frame are final-third passes (yards). */
  finalThirdMinX: number;
  /** Play patterns excluded from directness (dead-ball restarts). */
  setPiecePlayPatterns: readonly string[];
  /** Goals above which the Poisson-total comparison folds its tail into one bucket. */
  poissonMaxGoals: number;
  /** Minutes with a published percentile a position group needs to be scored. */
  minGroupMinutes: number;
}

export function defaultTeamMetricConfig(): TeamMetricConfig {
  const t = TUNABLES.team;
  return {
    ppdaZoneMaxX: t.ppdaZoneMaxX.value,
    finalThirdMinX: t.finalThirdMinX.value,
    setPiecePlayPatterns: t.setPiecePlayPatterns.value,
    poissonMaxGoals: t.poissonMaxGoals.value,
    minGroupMinutes: t.minGroupMinutes.value,
  };
}
