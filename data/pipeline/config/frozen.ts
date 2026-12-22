/**
 * Settings of the frozen build: a second copy of the app whose fitted and computed values come only from
 * Premier League 2015/16 matches before 2016-01-01.
 *
 * Design position: every value is fixed by docs/case-study/PROTOCOL.md section 2, written before any result was
 * seen, so none of them is a tunable. The app's own thresholds stay in packages/shared/src/tunables.ts.
 */
import type { PositionGroupId } from '../../../packages/shared/src/metrics-catalog.ts';
import type { ScopeName } from './scopes.ts';

export interface FrozenSettings {
  scope: ScopeName;
  /** The first match day that is left out. */
  freezeDate: string;
  expectedMatches: number;
  /** Written inside every frozen model file. */
  scopeLabel: string;
  minMinutesLeague: number;
  minPoolSize: number;
  similarity: { minHalfMinutes: number; sensitivityMinutes: number[] };
  /** Players in each percentile pool at the minutes bar above; the checks compare the build with them. */
  poolSizes: Readonly<Record<PositionGroupId, number>>;
}

export const FROZEN_SETTINGS: FrozenSettings = {
  scope: 'pl1516',
  freezeDate: '2016-01-01',
  expectedMatches: 190,
  scopeLabel: 'pl1516-before-2016-01-01',
  minMinutesLeague: 450,
  minPoolSize: 20,
  similarity: { minHalfMinutes: 225, sensitivityMinutes: [450] },
  poolSizes: { GK: 24, CB: 59, FB: 56, DM_CM: 64, AM_W: 75, ST: 39 },
};
