/**
 * URL state of the Home screen, parsed identically on the server (first paint from
 * `searchParams`, shareable links) and in the client (`useQueryStates`). One definition means the
 * server's page 1 and the client's refetches can never disagree about what a URL means.
 */
import { keyMetricIds, POSITION_GROUPS } from '@scoutlens/shared';
import {
  createSearchParamsCache,
  type inferParserType,
  parseAsFloat,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from 'nuqs/server';
import type { SearchParams } from './api';

/** Rows per page: the compact table is built to be scanned, so it shows more of them. */
export const PAGE_SIZE_DETAILED = 20;
export const PAGE_SIZE_COMPACT = 50;

export const HOME_VIEWS = ['compact', 'detailed'] as const;
export type HomeView = (typeof HOME_VIEWS)[number];

export function pageSizeFor(view: HomeView): number {
  return view === 'compact' ? PAGE_SIZE_COMPACT : PAGE_SIZE_DETAILED;
}

/** Under ~10 full matches a per-90 figure swings too much to rank on (shown to the user with the filter). */
export const DEFAULT_MIN_MINUTES = 900;

/** Sort used when no position is chosen: non-penalty xG per 90 (the API sorts by one metric at a time). */
export const DEFAULT_SORT = 'npxg';

/**
 * What the table is sorted by. Unset means the scouting default: the lead (first) key metric of
 * the chosen position, else non-penalty xG. Minutes played is the least interesting order.
 */
export function resolveSort(p: { sort: string | null; pos: HomeParams['pos'] }): string {
  if (p.sort) return p.sort;
  return (p.pos ? keyMetricIds(p.pos)[0] : undefined) ?? DEFAULT_SORT;
}

export const homeParsers = {
  q: parseAsString.withDefault(''),
  comp: parseAsString,
  pos: parseAsStringLiteral(POSITION_GROUPS),
  ageMin: parseAsFloat,
  ageMax: parseAsFloat,
  minMinutes: parseAsInteger.withDefault(DEFAULT_MIN_MINUTES),
  /** Null means "the default for this view": see `resolveSort`. */
  sort: parseAsString,
  /** A metric sort ranks by the season total or by the per-90 rate; the total is the default. */
  basis: parseAsStringLiteral(['total', 'per90'] as const).withDefault('total'),
  dir: parseAsStringLiteral(['asc', 'desc'] as const).withDefault('desc'),
  page: parseAsInteger.withDefault(1),
  /** Table density: the compact rows are the default, `detailed` keeps the long metric bars. */
  view: parseAsStringLiteral(HOME_VIEWS).withDefault('compact'),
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
    sort: resolveSort(p),
    // The API's default is the total, so it is only sent when the rate was chosen.
    basis: p.basis === 'per90' ? 'per90' : undefined,
    dir: p.dir,
    page: Math.max(1, p.page),
    pageSize: pageSizeFor(p.view),
  };
}

/** Stable key for TanStack Query and for "do the server's params equal the current ones". */
export function searchKey(params: SearchParams): string {
  return JSON.stringify(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
}
