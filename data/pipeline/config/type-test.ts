/**
 * Settings of the player type test: the frozen build of La Liga, Serie A and Ligue 1 2015/16, and the full-season
 * build of the same leagues that the outcome is measured in.
 *
 * Design position: every value is fixed by docs/type-test/PROTOCOL.md, written before the leagues were downloaded, so
 * none of them is a tunable. The thresholds are the ones of the Premier League frozen build. The counts are the one
 * thing the data has to supply: they are counted, committed and only then built against.
 */
import { FROZEN_SETTINGS } from './frozen.ts';
import type { LeagueSettings, PoolSizes } from './frozen.ts';

/** Matches each league holds for the whole season. Any other count stops the test. */
export const SEASON_MATCHES: Readonly<Record<string, number>> = {
  '11_27': 380,
  '12_27': 380,
  '7_27': 377,
};

export type BeforeFreezeCounts = Readonly<
  Record<string, { expectedMatches: number; poolSizes: PoolSizes }>
>;

/**
 * Per league: matches before the freeze and players in each percentile pool (450+ minutes). Counts only, from
 * `pnpm data:type-test counts`. null until they have been counted.
 */
export const BEFORE_FREEZE = null as BeforeFreezeCounts | null;

const SHARED = {
  scope: 'types_test_1516',
  minMinutesLeague: FROZEN_SETTINGS.minMinutesLeague,
  minPoolSize: FROZEN_SETTINGS.minPoolSize,
  similarity: FROZEN_SETTINGS.similarity,
} as const;

export function frozenTestSettings(
  counts: BeforeFreezeCounts | null = BEFORE_FREEZE,
): LeagueSettings {
  if (!counts)
    throw new Error(
      'the counts before the freeze are not recorded. Run pnpm data:type-test counts, put them in data/pipeline/config/type-test.ts and commit.',
    );
  return {
    ...SHARED,
    freezeDate: FROZEN_SETTINGS.freezeDate,
    scopeLabel: 'types-test-before-2016-01-01',
    leagues: counts,
  };
}

/** The same build over every match: no date is as late as this one. Its pools decide nothing, so none is checked. */
export const YARDSTICK_SETTINGS: LeagueSettings = {
  ...SHARED,
  freezeDate: '9999-12-31',
  scopeLabel: 'types-test-full-season',
  leagues: Object.fromEntries(
    Object.entries(SEASON_MATCHES).map(([compSeason, expectedMatches]) => [
      compSeason,
      { expectedMatches, poolSizes: null },
    ]),
  ),
};
