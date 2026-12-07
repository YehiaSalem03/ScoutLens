/**
 * URL state of the Home screen, parsed identically on the server (first paint from
 * `searchParams`, shareable links) and in the client (`useQueryStates`). One definition means the
 * server's page 1 and the client's refetches can never disagree about what a URL means.
 */
import { POSITION_GROUPS } from '@scoutlens/shared';
import {
  createSearchParamsCache,
  type inferParserType,
  parseAsFloat,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from 'nuqs/server';
import type { SearchParams } from './api';

export const PAGE_SIZE = 20;

export const homeParsers = {
  q: parseAsString.withDefault(''),
  comp: parseAsString,
  pos: parseAsStringLiteral(POSITION_GROUPS),
  ageMin: parseAsFloat,
  ageMax: parseAsFloat,
  minMinutes: parseAsInteger.withDefault(0),
  sort: parseAsString.withDefault('minutes'),
  dir: parseAsStringLiteral(['asc', 'desc'] as const).withDefault('desc'),
  page: parseAsInteger.withDefault(1),
};

export const homeParamsCache = createSearchParamsCache(homeParsers);

export type HomeParams = inferParserType<typeof homeParsers>;

/** URL state to the API query; empty strings and nulls drop out so the request stays minimal. */
export function toSearchParams(p: HomeParams): SearchParams {
  return {
    q: p.q.trim() || undefined,
    comp: p.comp ?? undefined,
    pos: p.pos ?? undefined,
    ageMin: p.ageMin ?? undefined,
    ageMax: p.ageMax ?? undefined,
    minMinutes: p.minMinutes,
    sort: p.sort,
    dir: p.dir,
    page: Math.max(1, p.page),
    pageSize: PAGE_SIZE,
  };
}

/** Stable key for TanStack Query and for "do the server's params equal the current ones". */
export function searchKey(params: SearchParams): string {
  return JSON.stringify(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
}
