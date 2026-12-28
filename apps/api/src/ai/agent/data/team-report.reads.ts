/** The rows `team_report` is written from, read as the team page reads them. */
import type { PositionGroupId, RatingGroupId } from '@scoutlens/shared';
import type { Db, SqlValue } from '../../../data/duckdb.service';
import type { TeamSeasonRow } from '../../../teams/context';

const BLOCK_SIZE = 5;
const KEY_PLAYERS = 3;

export interface SumRow {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  pts: number;
  xpts: number | null;
  gf: number;
  ga: number;
  xg_for: number | null;
  xg_against: number | null;
}

export interface FormationRow {
  formation: string;
  n: number;
}

export interface PositionRow {
  position_group: PositionGroupId;
  percentile: number | null;
}

export interface SetPieceRow {
  side: 'for' | 'against';
  shots: number;
  goals: number;
  xg: number | null;
  rank: number | null;
}

export type HomeAwayRow = SumRow & { home: boolean };
export type BlockRow = SumRow & { first: number; last: number };

export interface LeaderRow {
  player_id: number;
  name: string;
  nickname: string | null;
  value: number;
}

const SUMS = `
  count(*)::INTEGER AS matches,
  count(*) FILTER (WHERE tm.gf > tm.ga)::INTEGER AS wins,
  count(*) FILTER (WHERE tm.gf = tm.ga)::INTEGER AS draws,
  count(*) FILTER (WHERE tm.gf < tm.ga)::INTEGER AS losses,
  sum(tm.pts)::INTEGER AS pts, sum(tm.xpts)::DOUBLE AS xpts,
  sum(tm.gf)::INTEGER AS gf, sum(tm.ga)::INTEGER AS ga,
  sum(tm.xg_for)::DOUBLE AS xg_for, sum(tm.xg_against)::DOUBLE AS xg_against`;

export async function readSeasonRow(
  db: Db,
  id: number,
  comp: string,
): Promise<TeamSeasonRow | undefined> {
  const [row] = await db.all<TeamSeasonRow>(
    `SELECT team_id::INTEGER AS team_id, comp_season, matches::INTEGER AS matches,
            pts::INTEGER AS pts, gf::INTEGER AS gf, ga::INTEGER AS ga,
            own_goals_for::INTEGER AS own_goals_for, own_goals_against::INTEGER AS own_goals_against,
            xg_for, xg_against, xpts, ppda, field_tilt, directness, npxg_per_shot,
            high_turnovers::INTEGER AS high_turnovers,
            league_rank_xg_for::INTEGER AS league_rank_xg_for,
            league_rank_xg_against::INTEGER AS league_rank_xg_against,
            league_rank_xpts::INTEGER AS league_rank_xpts,
            league_rank_ppda::INTEGER AS league_rank_ppda,
            league_rank_field_tilt::INTEGER AS league_rank_field_tilt,
            league_rank_directness::INTEGER AS league_rank_directness,
            league_rank_npxg_per_shot::INTEGER AS league_rank_npxg_per_shot,
            league_rank_high_turnovers::INTEGER AS league_rank_high_turnovers
     FROM team_season WHERE team_id = ? AND comp_season = ?`,
    [id, comp],
  );
  return row;
}

/** Finishing place and league size, in the order the league table and the team header use. */
export async function readLeaguePlace(db: Db, id: number, comp: string) {
  const [place] = await db.all<{ rank: number; teams: number }>(
    `SELECT rank, teams FROM (
       SELECT team_id, (row_number() OVER (ORDER BY pts DESC, (gf - ga) DESC, gf DESC, team_id))::INTEGER AS rank,
              (count(*) OVER ())::INTEGER AS teams
       FROM team_season WHERE comp_season = ?) WHERE team_id = ?`,
    [comp, id],
  );
  return place;
}

export function readFormations(db: Db, id: number, comp: string): Promise<FormationRow[]> {
  return db.all<FormationRow>(
    `SELECT f.formation, count(*)::INTEGER AS n
     FROM team_match_formation f JOIN matches m ON m.match_id = f.match_id
     WHERE f.team_id = ? AND m.comp_season = ?
     GROUP BY f.formation ORDER BY n DESC, f.formation LIMIT 3`,
    [id, comp],
  );
}

export function readPositionStrength(db: Db, id: number, comp: string): Promise<PositionRow[]> {
  return db.all<PositionRow>(
    `SELECT position_group, weighted_percentile AS percentile FROM position_strength
     WHERE team_id = ? AND comp_season = ?
     ORDER BY weighted_percentile DESC NULLS LAST, position_group`,
    [id, comp],
  );
}

/** The groups the build rated; where centre-backs or midfielders are, strength is a mean rating. */
export function readRatedGroups(db: Db, comp: string) {
  return db.all<{ rating_group: RatingGroupId }>(
    'SELECT DISTINCT rating_group FROM player_rating WHERE comp_season = ? AND is_primary',
    [comp],
  );
}

export function readSetPieces(db: Db, id: number, comp: string): Promise<SetPieceRow[]> {
  return db.all<SetPieceRow>(
    `SELECT side, shots::INTEGER AS shots, goals::INTEGER AS goals, xg, rank_xg::INTEGER AS rank
     FROM team_set_piece WHERE team_id = ? AND comp_season = ? AND origin = 'set_pieces'
     ORDER BY side DESC`,
    [id, comp],
  );
}

export function readHomeAway(db: Db, id: number, comp: string): Promise<HomeAwayRow[]> {
  return db.all<HomeAwayRow>(
    `SELECT (m.home_team_id = tm.team_id) AS home, ${SUMS}
     FROM team_match tm JOIN matches m ON m.match_id = tm.match_id
     WHERE tm.team_id = ? AND m.comp_season = ? GROUP BY home ORDER BY home DESC`,
    [id, comp],
  );
}

/** The season in runs of consecutive matches. */
export function readBlocks(db: Db, id: number, comp: string): Promise<BlockRow[]> {
  return db.all<BlockRow>(
    `WITH tm AS (
       SELECT tm.*, (row_number() OVER (ORDER BY m.match_date, tm.match_id))::INTEGER AS n
       FROM team_match tm JOIN matches m ON m.match_id = tm.match_id
       WHERE tm.team_id = ? AND m.comp_season = ?
     )
     SELECT min(n)::INTEGER AS first, max(n)::INTEGER AS last, ${SUMS}
     FROM tm GROUP BY (n - 1) // ${BLOCK_SIZE} ORDER BY first`,
    [id, comp],
  );
}

function readLeaders(db: Db, sql: string, values: SqlValue[]): Promise<LeaderRow[]> {
  return db.all<LeaderRow>(`${sql} ORDER BY value DESC, p.name LIMIT ${KEY_PLAYERS}`, values);
}

export function readTopScorers(db: Db, id: number, comp: string): Promise<LeaderRow[]> {
  return readLeaders(
    db,
    `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, count(*)::DOUBLE AS value
       FROM shots s JOIN matches m ON m.match_id = s.match_id JOIN players p ON p.player_id = s.player_id
       WHERE s.team_id = ? AND m.comp_season = ? AND s.is_goal
       GROUP BY p.player_id, p.name, p.nickname`,
    [id, comp],
  );
}

export function readMetricLeaders(
  db: Db,
  id: number,
  comp: string,
  metric: string,
): Promise<LeaderRow[]> {
  return readLeaders(
    db,
    `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, sm.total AS value
       FROM player_season ps
       JOIN player_season_metric sm ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = ?
       JOIN players p ON p.player_id = ps.player_id
       WHERE ps.team_id = ? AND ps.comp_season = ? AND sm.total > 0`,
    [metric, id, comp],
  );
}
