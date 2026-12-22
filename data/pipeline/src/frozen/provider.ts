/**
 * A view of a data provider that ends at a date.
 *
 * Design position: the filter sits at the provider, the one door match data comes through, so nothing downstream
 * (Parquet, DuckDB, model fits) can see a later match. A match with no readable date stops the run instead of being
 * guessed onto either side. The raw cache is only read: nothing is downloaded and the cache index is not rewritten.
 */
import type { DataProvider, MatchRef } from '../providers/data-provider.ts';

function matchDay(ref: MatchRef): string {
  const day = ref.raw['match_date'];
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))
    throw new Error(
      `match ${ref.matchId} has no usable match_date (expected YYYY-MM-DD). Fetch the match list again.`,
    );
  return day;
}

export function beforeDate(provider: DataProvider, date: string): DataProvider {
  const assertEarlier = (ref: MatchRef): void => {
    if (matchDay(ref) >= date)
      throw new Error(`match ${ref.matchId} is on or after ${date} and must not be read.`);
  };
  return {
    id: provider.id,
    competitionNames: (spec) => provider.competitionNames(spec),
    listMatches: async (spec) =>
      (await provider.listMatches(spec)).filter((ref) => matchDay(ref) < date),
    fetchMatch: async (ref) => {
      assertEarlier(ref);
      if (await provider.isCached(ref)) return 'cached';
      throw new Error(`match ${ref.matchId} is not in the raw cache. Run data:fetch first.`);
    },
    isCached: (ref) => provider.isCached(ref),
    loadMatch: async (ref) => {
      assertEarlier(ref);
      return provider.loadMatch(ref);
    },
    flush: () => Promise.resolve(),
  };
}
