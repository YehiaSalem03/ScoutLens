/** Who `rank_players` ranks: the season, the clubs and the players the request's filters leave. */
import { TUNABLES, metricById, type PositionGroupId, type RatingGroupId } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { similarQuerySchema } from '../../../similarity/similarity.schemas';
import { ToolInputError } from '../tools/types';
import type { DataOutcome } from './figures';
import type { RankPlayersArgs, Similar } from './rank-players.query';
import { MIDFIELD_GROUPS, seasonIsRated, type Midfield } from './ratings';
import { findPlayer, findTeam, readPlayers, resolveComp, type PlayerRow } from './resolve';

/** The player a `similar_to` list is measured against, and how like him each other player is. */
export interface Likeness {
  target: PlayerRow;
  scores: Map<number, number>;
}

/** A name that could mean more than one player or team; the outcome asks which. */
interface Ambiguous {
  ambiguous: DataOutcome;
}

/** The season ranked in: the named player's when the list is of players like him. */
export async function findSeason(
  db: Db,
  args: RankPlayersArgs,
  similar: Similar,
): Promise<Ambiguous | { comp: string; likeness: Likeness | undefined }> {
  if (!args.similar_to) return { comp: await resolveComp(db, args.comp), likeness: undefined };
  const found = await findPlayer(db, args.similar_to, args.comp);
  if ('ambiguous' in found) return found;
  const target = found.player;
  const comp = target.comp_season;
  const result = await similar(
    target.player_id,
    similarQuerySchema.parse({ comp, limit: TUNABLES.similarity.maxLimit.value }),
  );
  if (!result.available) throw new ToolInputError(result.reason ?? 'No similar players.');
  const scores = new Map<number, number>();
  for (const r of result.results) if (r.comp_season === comp) scores.set(r.player_id, r.score);
  return { comp, likeness: { target, scores } };
}

export interface TeamFilter {
  only: number | undefined;
  excluded: Set<number>;
}

export async function findTeamFilter(
  db: Db,
  args: RankPlayersArgs,
  comp: string,
): Promise<Ambiguous | TeamFilter> {
  let only: number | undefined;
  if (args.team) {
    const found = await findTeam(db, args.team, comp);
    if ('ambiguous' in found) return found;
    only = found.team.team_id;
  }
  const excluded = new Set<number>();
  for (const name of args.exclude_teams ?? []) {
    const found = await findTeam(db, name, comp);
    if ('ambiguous' in found) return found;
    excluded.add(found.team.team_id);
  }
  return { only, excluded };
}

/** The positions ranked among, or undefined for all of them. */
export function positionsAsked(
  args: RankPlayersArgs,
  metricIds: string[],
): PositionGroupId[] | undefined {
  if (args.midfield) return ['DM_CM'];
  if (args.position?.length) return args.position;
  // Zero is best on a fewer-is-better metric, so players who never do the job would lead it.
  const restricted = metricIds
    .map((id) => metricById(id))
    .filter((d) => d && (d.polarity === 'lower_better' || d.groups.join() === 'GK'));
  return restricted.length > 0 ? [...new Set(restricted.flatMap((d) => d!.groups))] : undefined;
}

/** A player's row in the one rating group a list is read in. */
export interface GroupRating {
  player_id: number;
  is_primary: boolean;
  between_roles: boolean;
  score: number;
  rank: number;
  pool_size: number;
}

export interface Ratings {
  /** The one rating group the list is read in, if any. */
  group: RatingGroupId | undefined;
  byPlayer: Map<number, GroupRating>;
  /** Percentiles within the group's own pool, keyed `player|metric`. */
  inPool: Map<string, number | null>;
}

export async function readRatings(
  db: Db,
  comp: string,
  midfield: Midfield | undefined,
  byRating: boolean,
): Promise<Ratings> {
  const group: RatingGroupId | undefined = midfield
    ? MIDFIELD_GROUPS[midfield]
    : byRating
      ? 'CB'
      : undefined;
  if (group && !(await seasonIsRated(db, comp)))
    throw new ToolInputError('This data has no position ratings.');
  const byPlayer = group ? await readGroup(db, comp, group) : new Map<number, GroupRating>();
  // A midfield pool is narrower than the stored percentiles' pool, so it is read and named.
  const inPool = midfield
    ? await readPoolPercentiles(db, comp, group!)
    : new Map<string, number | null>();
  return { group, byPlayer, inPool };
}

async function readGroup(
  db: Db,
  comp: string,
  group: RatingGroupId,
): Promise<Map<number, GroupRating>> {
  const rows = await db.all<GroupRating>(
    `SELECT player_id::INTEGER AS player_id, is_primary, between_roles, score,
            rank::INTEGER AS rank, pool_size::INTEGER AS pool_size
     FROM player_rating WHERE comp_season = ? AND rating_group = ?`,
    [comp, group],
  );
  return new Map(rows.map((r) => [r.player_id, r]));
}

/** The pool percentile of every stat of the group's rating, keyed by player and metric. */
async function readPoolPercentiles(
  db: Db,
  comp: string,
  group: RatingGroupId,
): Promise<Map<string, number | null>> {
  const rows = await db.all<{ player_id: number; metric_id: string; percentile: number | null }>(
    `SELECT player_id::INTEGER AS player_id, metric_id, percentile
     FROM player_rating_metric WHERE comp_season = ? AND rating_group = ?`,
    [comp, group],
  );
  return new Map(rows.map((r) => [`${r.player_id}|${r.metric_id}`, r.percentile]));
}

export interface PlayerFilters {
  minMinutes: number;
  positions: PositionGroupId[] | undefined;
  teams: TeamFilter;
  ratings: Ratings;
  likeness: Likeness | undefined;
}

/** The season's players who pass every filter; `unknownAge` counts those an age limit cannot judge. */
export async function findPlayers(
  db: Db,
  comp: string,
  args: RankPlayersArgs,
  { minMinutes, positions, teams, ratings, likeness }: PlayerFilters,
): Promise<{ players: PlayerRow[]; unknownAge: number }> {
  const filtered = (await readPlayers(db, comp)).filter(
    (p) =>
      p.minutes >= minMinutes &&
      (args.max_minutes === undefined || p.minutes <= args.max_minutes) &&
      (!positions || (p.position_group !== null && positions.includes(p.position_group))) &&
      (teams.only === undefined || p.team_id === teams.only) &&
      (p.team_id === null || !teams.excluded.has(p.team_id)) &&
      // A player between roles has a row in both midfield groups, so is on both lists.
      (!ratings.group || ratings.byPlayer.has(p.player_id)) &&
      (!likeness || likeness.scores.has(p.player_id)),
  );
  const ageLimited = args.age_min !== undefined || args.age_max !== undefined;
  const players = filtered.filter(
    (p) =>
      !ageLimited ||
      (p.age !== null &&
        (args.age_min === undefined || p.age >= args.age_min) &&
        (args.age_max === undefined || p.age <= args.age_max)),
  );
  const unknownAge = ageLimited ? filtered.filter((p) => p.age === null).length : 0;
  return { players, unknownAge };
}
