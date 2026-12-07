/**
 * The seam between "where match data comes from" and everything after it.
 *
 * Design position: a provider owns transport, caching and the mapping into the
 * standardised shapes; nothing downstream knows which vendor produced a row. This is
 * what lets the Understat adapter (phase 6e) sit beside StatsBomb without touching the
 * Parquet or DuckDB steps.
 */
import type { CompSeasonSpec } from '../../config/scopes.ts';
import type { StdMatchData } from '../standardise/types.ts';

export interface MatchRef {
  matchId: number;
  compSeason: string;
  /** The source's modification stamp: with matchId it is the idempotency key. */
  lastUpdated: string | null;
  /** The provider's own record of the match (opaque to callers). */
  raw: Record<string, unknown>;
}

export type FetchResult = 'cached' | 'fetched';

export interface CompetitionNames {
  competitionName: string;
  seasonName: string;
}

export interface DataProvider {
  /** Namespace of the raw cache. */
  readonly id: string;
  /** Human names from the source, or null if it does not list the competition-season. */
  competitionNames(spec: CompSeasonSpec): Promise<CompetitionNames | null>;
  /** Every match the source lists for the competition-season (the source's claim). */
  listMatches(spec: CompSeasonSpec): Promise<MatchRef[]>;
  /** Ensures the match's raw files are in the local cache. Skips when already current. */
  fetchMatch(ref: MatchRef): Promise<FetchResult>;
  /** Whether the match's raw files are in the cache at the stamp `ref` names. */
  isCached(ref: MatchRef): Promise<boolean>;
  /** Reads a cached match and maps it into the standardised shapes. */
  loadMatch(ref: MatchRef): Promise<StdMatchData>;
  /** Persists any cache bookkeeping; called after a batch of fetches. */
  flush(): Promise<void>;
}
