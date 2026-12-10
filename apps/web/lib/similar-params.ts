/**
 * URL state of the Similar screen: the player is in the path, everything else is a filter in
 * the query string. `comp` is shared with the competition switcher in the top bar.
 */
import { createSearchParamsCache, parseAsBoolean, parseAsFloat, parseAsString } from 'nuqs/server';
import type { SimilarFilters } from './api';

export const similarParsers = {
  comp: parseAsString,
  maxAge: parseAsFloat,
  maxMinutes: parseAsFloat,
  otherCompsOnly: parseAsBoolean.withDefault(false),
};

export const similarParamsCache = createSearchParamsCache(similarParsers);

type Parsed = {
  comp: string | null;
  maxAge: number | null;
  maxMinutes: number | null;
  otherCompsOnly: boolean;
};

/** URL state to the API query. Out-of-range numbers are dropped, not sent: the API would answer 400. */
export function toSimilarFilters(p: Parsed, comp: string | undefined): SimilarFilters {
  return {
    comp,
    maxAge: p.maxAge !== null && p.maxAge >= 10 && p.maxAge <= 60 ? p.maxAge : undefined,
    maxMinutes:
      p.maxMinutes !== null && p.maxMinutes >= 1 && p.maxMinutes <= 10_000
        ? p.maxMinutes
        : undefined,
    otherCompsOnly: p.otherCompsOnly || undefined,
  };
}

export function similarKey(f: SimilarFilters): string {
  return JSON.stringify([
    f.comp ?? null,
    f.maxAge ?? null,
    f.maxMinutes ?? null,
    f.otherCompsOnly ?? false,
  ]);
}
