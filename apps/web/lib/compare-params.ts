/**
 * URL state of the Compare screen, parsed identically on the server (first paint, shareable
 * link) and in the client. The ids are the whole state: names and figures are derived from them.
 */
import { TUNABLES } from '@scoutlens/shared';
import {
  createSearchParamsCache,
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
} from 'nuqs/server';

export const compareParsers = {
  ids: parseAsArrayOf(parseAsInteger).withDefault([]),
  comp: parseAsString,
};

export const compareParamsCache = createSearchParamsCache(compareParsers);

export const MIN_COMPARE = TUNABLES.compare.minPlayers.value;
export const MAX_COMPARE = TUNABLES.compare.maxPlayers.value;

/** Positive, distinct ids, capped at the maximum: a hand-edited URL must never reach the API as a 400. */
export function cleanIds(ids: readonly number[]): number[] {
  return [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_COMPARE);
}

/** Stable key for TanStack Query. */
export function compareKey(ids: readonly number[], comp: string | null | undefined): string {
  return `${ids.join(',')}|${comp ?? ''}`;
}
