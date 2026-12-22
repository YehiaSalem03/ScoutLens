/**
 * Thresholds the team transforms read, taken from the shared tunables.
 *
 * Design position: same as the player config. Node cannot resolve the shared package's
 * extensionless imports, so the import-free tunables file is imported by relative path
 * (the Docker image must copy packages/shared/src/{tunables,metrics-catalog}.ts).
 */
import { TUNABLES } from '../../../../../packages/shared/src/tunables.ts';
import { PITCH_LENGTH } from '../../standardise/geometry.ts';

export interface TeamMetricConfig {
  /** Opponent passes count toward PPDA at or below this x in THEIR frame (yards). */
  ppdaZoneMaxX: number;
  /** Passes at or beyond this x in the acting team's frame are final-third passes (yards). */
  finalThirdMinX: number;
  /** Play patterns excluded from directness (dead-ball restarts). */
  setPiecePlayPatterns: readonly string[];
  /** A possession that starts at or beyond this x (acting team's frame, yards) is a high turnover. */
  highTurnoverMinX: number;
  /** Play patterns of the possessions that count as high turnovers (open play). */
  highTurnoverPlayPatterns: readonly string[];
  /** Goals above which the Poisson-total comparison folds its tail into one bucket. */
  poissonMaxGoals: number;
  /** Minutes with a published percentile a position group needs to be scored. */
  minGroupMinutes: number;
  setPieces: SetPieceConfig;
}

export interface SetPieceConfig {
  /** A shot this many seconds or fewer after a restart still counts as that set piece. */
  windowSeconds: number;
  /** A free-kick pass from this x or beyond (acting team's frame, yards) starts a set piece. */
  freeKickMinX: number;
  /** A throw-in from this x or beyond is a long throw when it also lands in the box. */
  longThrowMinX: number;
  /** The penalty area (acting team's frame, yards): x from boxMinX, y from boxMinY to boxMaxY. */
  boxMinX: number;
  boxMinY: number;
  boxMaxY: number;
  /** Central share of the likely range, for ranks and for goals from the same chances. */
  range: number;
  /** Rounds of match resampling behind a rank's likely range. */
  resamples: number;
  /** Seed of the resampling. */
  seed: number;
}

export function defaultTeamMetricConfig(): TeamMetricConfig {
  const t = TUNABLES.team;
  return {
    ppdaZoneMaxX: t.ppdaZoneMaxX.value,
    finalThirdMinX: t.finalThirdMinX.value,
    setPiecePlayPatterns: t.setPiecePlayPatterns.value,
    highTurnoverMinX:
      PITCH_LENGTH - t.highTurnoverMetres.value * TUNABLES.progressive.yardsPerMetre.value,
    highTurnoverPlayPatterns: t.highTurnoverPlayPatterns.value,
    poissonMaxGoals: t.poissonMaxGoals.value,
    minGroupMinutes: t.minGroupMinutes.value,
    setPieces: {
      windowSeconds: t.setPieceWindowSeconds.value,
      freeKickMinX: t.setPieceFreeKickMinX.value,
      longThrowMinX: t.setPieceLongThrowMinX.value,
      boxMinX: t.setPieceBoxMinX.value,
      boxMinY: t.setPieceBoxMinY.value,
      boxMaxY: t.setPieceBoxMaxY.value,
      range: t.setPieceRange.value,
      resamples: t.setPieceResamples.value,
      seed: t.setPieceSeed.value,
    },
  };
}
