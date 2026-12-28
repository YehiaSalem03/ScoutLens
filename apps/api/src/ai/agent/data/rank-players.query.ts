/**
 * The shortlist behind `rank_players`.
 *
 * Players are ordered by their values, never by stored percentiles. A percentile
 * ranks a player inside one position, so sorting a mixed list by it puts a midfielder with few
 * goals above a striker with many. With several metrics each player's standing is worked out from
 * the values of the filtered players, and the weakest standing decides, so the top names are good
 * at all of them. Stored percentiles are still shown beside each figure.
 */
import { METRICS_CATALOG, TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { RATING_PLURALS } from '../../../players/rating-card';
import type { SimilarityService } from '../../../similarity/similarity.service';
import { ToolInputError } from '../tools/types';
import { Entities, figure, shownName, type DataOutcome } from './figures';
import {
  findPlayers,
  findSeason,
  findTeamFilter,
  positionsAsked,
  readRatings,
  type Likeness,
} from './rank-players.pool';
import {
  describeOrder,
  readStats,
  sortByRating,
  sortPool,
  type Reader,
} from './rank-players.ranking';
import { playerListRow } from './rank-players.rows';
import type { Midfield } from './ratings';

/** Season totals the catalog does not list: every goal, and finishing against xG. */
export const EXTRA_METRICS = ['goals', 'goals_minus_xg'] as const;
export const RANK_METRIC_IDS = [
  ...METRICS_CATALOG.map((m) => m.id),
  ...EXTRA_METRICS,
] as unknown as [string, ...string[]];
export const RANK_ORDERS = ['rate', 'season_total', 'minutes', 'position_rating'] as const;
export const RANK_DEFAULT_LIMIT = 5;
export const RANK_MAX_LIMIT = 8;

export type RankOrder = (typeof RANK_ORDERS)[number];

export interface RankPlayersArgs {
  metrics?: string[] | undefined;
  position?: PositionGroupId[] | undefined;
  age_min?: number | undefined;
  age_max?: number | undefined;
  min_minutes?: number | undefined;
  max_minutes?: number | undefined;
  team?: string | undefined;
  exclude_teams?: string[] | undefined;
  similar_to?: string | undefined;
  midfield?: Midfield | undefined;
  order_by?: RankOrder | undefined;
  limit?: number | undefined;
  comp?: string | undefined;
}

export type Similar = SimilarityService['similar'];

/** Refuses a request there is no single way to rank, and settles the metrics and the order. */
function checkRequest(args: RankPlayersArgs): { ids: string[]; order: RankOrder } {
  const ids = [...new Set(args.metrics ?? [])].slice(0, 5);
  const unknown = ids.filter((id) => !RANK_METRIC_IDS.includes(id));
  if (unknown.length > 0) throw new ToolInputError(`Unknown metric: ${unknown.join(', ')}.`);
  const order = args.order_by ?? 'rate';
  const byRating = order === 'position_rating';
  if (ids.length === 0 && !args.similar_to && !byRating)
    throw new ToolInputError('Give metrics, similar_to or both.');
  if (args.midfield && args.position?.length && !args.position.includes('DM_CM'))
    throw new ToolInputError('midfield is for position DM_CM only.');
  if (byRating && !args.midfield && args.position?.join() !== 'CB')
    throw new ToolInputError(
      "Ratings rank one group at a time: give position ['CB'], or midfield six or eight.",
    );
  return { ids, order };
}

/** Whether filters cut the list down, so that first in it is not first in the league. */
function isNarrowed(
  args: RankPlayersArgs,
  minMinutes: number,
  positions: PositionGroupId[] | undefined,
  readers: Reader[],
): boolean {
  // The usual minutes, and a position no other could be measured in (goals prevented), do not.
  const everyone = new Set(['metrics', 'order_by', 'limit', 'comp']);
  if (minMinutes === TUNABLES.metrics.minMinutesLeague.value) everyone.add('min_minutes');
  if (positions && readers.every((r) => r.def?.groups.every((g) => positions.includes(g))))
    everyone.add('position');
  return Object.entries(args).some(([key, v]) => v !== undefined && !everyone.has(key));
}

/** What was left out of the list, and why. */
function poolCaveats(unknownAge: number, unranked: number, minMinutes: number): string[] {
  const caveats: string[] = [];
  if (unknownAge > 0)
    caveats.push(
      `${unknownAge} ${unknownAge === 1 ? 'player' : 'players'} of unknown age left out.`,
    );
  if (unranked > 0)
    caveats.push(
      `${unranked} players were left out because the data has no ranked value for them on every metric.`,
    );
  if (minMinutes < TUNABLES.metrics.minMinutesLeague.value)
    caveats.push('Players with few minutes have no per 90 figures, so most cannot be ranked.');
  return caveats;
}

function listTitle(
  likeness: Likeness | undefined,
  ratedPlural: string | undefined,
  names: string,
): string {
  const rankedOn = ratedPlural ? 'position rating' : names;
  if (likeness)
    return `Players like ${shownName(likeness.target)}${rankedOn ? ` ranked on ${rankedOn}` : ''}`;
  return ratedPlural ? `Best rated ${ratedPlural}` : `Ranked players on ${names}`;
}

export async function rankPlayers(
  db: Db,
  args: RankPlayersArgs,
  similar: Similar,
): Promise<DataOutcome> {
  const { ids, order } = checkRequest(args);
  const byRating = order === 'position_rating';

  const season = await findSeason(db, args, similar);
  if ('ambiguous' in season) return season.ambiguous;
  const { comp, likeness } = season;
  const teams = await findTeamFilter(db, args, comp);
  if ('ambiguous' in teams) return teams.ambiguous;
  const minMinutes = args.min_minutes ?? TUNABLES.metrics.minMinutesLeague.value;
  const positions = positionsAsked(args, ids);
  const ratings = await readRatings(db, comp, args.midfield, byRating);
  const filters = { minMinutes, positions, teams, ratings, likeness };
  const { players, unknownAge } = await findPlayers(db, comp, args, filters);

  const stats = await readStats(db, comp, ids, order);
  const { readers } = stats;
  const pool = players.filter((p) => readers.every((r) => r.value(p.player_id) !== null));
  const sorted = byRating
    ? sortByRating(pool, ratings.byPlayer)
    : sortPool(pool, readers, order, likeness?.scores ?? new Map());

  const entities = new Entities();
  if (likeness) entities.player(likeness.target.player_id, shownName(likeness.target));
  const names = readers.map((r) => r.label).join(', ');
  const narrowed = isNarrowed(args, minMinutes, positions, readers);
  const listing = { order, names, narrowed, length: sorted.length };
  const limit = Math.min(args.limit ?? RANK_DEFAULT_LIMIT, RANK_MAX_LIMIT);
  const rows = sorted
    .slice(0, limit)
    .map((p, i) => playerListRow(p, i, entities, stats, ratings, likeness, listing));

  return {
    title: listTitle(likeness, byRating ? RATING_PLURALS[ratings.group!] : undefined, names),
    data: {
      matched: figure(pool.length, 'players matching the filters', 'players'),
      ordering: describeOrder(readers, order),
      minimum_minutes: figure(minMinutes, 'minimum minutes', 'minutes'),
      players: rows,
    },
    entities: entities.all(),
    caveats: poolCaveats(unknownAge, players.length - pool.length, minMinutes),
  };
}
