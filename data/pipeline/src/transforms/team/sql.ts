/**
 * SQL for the team tables (team_match, team_season, position_strength). One statement per
 * step, run in order by apply.ts. The metrics live in SQL, once, so the tests exercise the
 * statements that fill the database rather than a TypeScript twin that could drift.
 *
 * Coordinates are in the ACTING team's frame (trap 1), so a team's own events are always
 * measured attacking left to right. The one place two teams share a pitch is PPDA, where the
 * pressing team's x is compared with the zone in the OPPONENT's frame: the opponent's own
 * 60% (x <= 72 in their frame) is x >= 120 - 72 in the presser's frame. Not flipping makes
 * a team's pressing look like it happens in its own half (a mirrored pressing map).
 */
import { PITCH_LENGTH } from '../../standardise/geometry.ts';
import type { TeamMetricConfig } from './config.ts';

const list = (values: readonly string[]): string =>
  values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ');

/** Events the team metrics read, from playing periods only (a shoot-out is not a match event). */
export const CREATE_EV_SQL = `CREATE TEMP TABLE _t_ev AS
SELECT match_id, team_id, type, outcome, x, y, end_x, end_y, play_pattern, xt_added
FROM events
WHERE period <= 4
  AND type IN ('Pass', 'Carry', 'Duel', 'Interception', 'Foul Committed', 'Dribbled Past', 'Own Goal For')`;

export const CREATE_SHOTS_SQL = `CREATE TEMP TABLE _t_shot AS
SELECT s.match_id, s.team_id, s.event_id, s.is_penalty, s.xg
FROM shots s JOIN events e ON e.event_id = s.event_id
WHERE e.period <= 4`;

/**
 * One row per high turnover: an open-play possession whose first located event by the team in
 * possession is at or beyond `highTurnoverMinX` in that team's frame (close to the opponent's
 * goal), and whether the team shot in it. The possession's own team comes from
 * `possession_team_id`, since a possession also holds the other team's pressures and duels.
 */
export function createHighTurnoverSql(cfg: TeamMetricConfig): string {
  return `CREATE TEMP TABLE _t_hto AS
WITH own AS (
  SELECT match_id, possession, team_id, idx, type, x, play_pattern
  FROM events
  WHERE period <= 4 AND possession IS NOT NULL AND team_id = possession_team_id
), start AS (
  SELECT match_id, possession, team_id, arg_min(x, idx) AS x, arg_min(play_pattern, idx) AS play_pattern
  FROM own WHERE x IS NOT NULL GROUP BY match_id, possession, team_id
), shot AS (
  SELECT DISTINCT match_id, possession, team_id FROM own WHERE type = 'Shot'
)
SELECT s.match_id, s.team_id, sh.match_id IS NOT NULL AS ended_in_shot
FROM start s
LEFT JOIN shot sh ON sh.match_id = s.match_id AND sh.possession = s.possession AND sh.team_id = s.team_id
WHERE s.x >= ${cfg.highTurnoverMinX} AND s.play_pattern IN (${list(cfg.highTurnoverPlayPatterns)})`;
}

/**
 * The tackles + interceptions + fouls + challenges of the PPDA denominator. A Duel carries an
 * outcome only when it is a tackle (aerials have none); "challenge" is StatsBomb's Dribbled
 * Past, recorded against the defender who was beaten.
 */
const DEFENSIVE_ACTION = `(type = 'Duel' AND outcome IS NOT NULL) OR type IN ('Interception', 'Foul Committed', 'Dribbled Past')`;

export function insertTeamMatchSql(
  cfg: TeamMetricConfig,
  available: { xg: boolean; xt: boolean },
): string {
  const presserMinX = PITCH_LENGTH - cfg.ppdaZoneMaxX;
  return `INSERT INTO team_match
  (match_id, team_id, opp_id, gf, ga, own_goals_for, own_goals_against, xg_for, xg_against, pts,
   ppda, field_tilt, directness, npxg_per_shot, xt_for, np_shots, npxg, ppda_passes, ppda_actions,
   final_third_passes, opp_final_third_passes, fwd_gain, move_distance, high_turnovers,
   high_turnover_shots)
WITH side AS (
  SELECT match_id, home_team_id AS team_id, away_team_id AS opp_id, home_score AS gf, away_score AS ga
  FROM matches WHERE home_score IS NOT NULL AND away_score IS NOT NULL
  UNION ALL
  SELECT match_id, away_team_id, home_team_id, away_score, home_score
  FROM matches WHERE home_score IS NOT NULL AND away_score IS NOT NULL
), og AS (
  SELECT match_id, team_id, count(*)::INTEGER AS n FROM _t_ev WHERE type = 'Own Goal For' GROUP BY 1, 2
), shot AS (
  SELECT match_id, team_id, sum(xg) AS xg,
         count(*) FILTER (WHERE NOT is_penalty)::INTEGER AS np_shots,
         sum(xg) FILTER (WHERE NOT is_penalty) AS npxg
  FROM _t_shot GROUP BY 1, 2
), passes AS (
  SELECT match_id, team_id,
         count(*) FILTER (WHERE x <= ${cfg.ppdaZoneMaxX})::INTEGER AS zone_passes,
         count(*) FILTER (WHERE x >= ${cfg.finalThirdMinX})::INTEGER AS final_third
  FROM _t_ev WHERE type = 'Pass' AND outcome IS DISTINCT FROM 'Injury Clearance' AND x IS NOT NULL
  GROUP BY 1, 2
), actions AS (
  SELECT match_id, team_id, count(*) FILTER (WHERE x >= ${presserMinX})::INTEGER AS zone_actions
  FROM _t_ev WHERE (${DEFENSIVE_ACTION}) AND x IS NOT NULL GROUP BY 1, 2
), moves AS (
  SELECT match_id, team_id,
         sum(GREATEST(end_x - x, 0)) AS fwd_gain,
         sum(sqrt((end_x - x) * (end_x - x) + (end_y - y) * (end_y - y))) AS move_distance
  FROM _t_ev
  WHERE (type = 'Carry' OR (type = 'Pass' AND outcome = 'Complete'))
    AND (play_pattern IS NULL OR play_pattern NOT IN (${list(cfg.setPiecePlayPatterns)}))
    AND x IS NOT NULL AND y IS NOT NULL AND end_x IS NOT NULL AND end_y IS NOT NULL
  GROUP BY 1, 2
), xt AS (
  SELECT match_id, team_id, sum(xt_added) AS xt FROM _t_ev WHERE type IN ('Pass', 'Carry') GROUP BY 1, 2
), hto AS (
  SELECT match_id, team_id, count(*)::INTEGER AS n, count(*) FILTER (WHERE ended_in_shot)::INTEGER AS shots
  FROM _t_hto GROUP BY 1, 2
)
SELECT s.match_id, s.team_id, s.opp_id, s.gf, s.ga,
  COALESCE(own_og.n, 0), COALESCE(opp_og.n, 0),
  ${available.xg ? 'COALESCE(own_shot.xg, 0)' : 'NULL'},
  ${available.xg ? 'COALESCE(opp_shot.xg, 0)' : 'NULL'},
  CASE WHEN s.gf > s.ga THEN 3 WHEN s.gf = s.ga THEN 1 ELSE 0 END,
  CASE WHEN COALESCE(own_act.zone_actions, 0) > 0
       THEN COALESCE(opp_pass.zone_passes, 0)::DOUBLE / own_act.zone_actions END,
  CASE WHEN COALESCE(own_pass.final_third, 0) + COALESCE(opp_pass.final_third, 0) > 0
       THEN COALESCE(own_pass.final_third, 0)::DOUBLE / (own_pass.final_third + COALESCE(opp_pass.final_third, 0)) END,
  CASE WHEN COALESCE(own_mv.move_distance, 0) > 0 THEN own_mv.fwd_gain / own_mv.move_distance END,
  ${available.xg ? 'CASE WHEN COALESCE(own_shot.np_shots, 0) > 0 THEN own_shot.npxg / own_shot.np_shots END' : 'NULL'},
  ${available.xt ? 'COALESCE(own_xt.xt, 0)' : 'NULL'},
  COALESCE(own_shot.np_shots, 0), ${available.xg ? 'COALESCE(own_shot.npxg, 0)' : 'NULL'},
  COALESCE(opp_pass.zone_passes, 0), COALESCE(own_act.zone_actions, 0),
  COALESCE(own_pass.final_third, 0), COALESCE(opp_pass.final_third, 0),
  COALESCE(own_mv.fwd_gain, 0), COALESCE(own_mv.move_distance, 0),
  COALESCE(own_hto.n, 0), COALESCE(own_hto.shots, 0)
FROM side s
LEFT JOIN og own_og ON own_og.match_id = s.match_id AND own_og.team_id = s.team_id
LEFT JOIN og opp_og ON opp_og.match_id = s.match_id AND opp_og.team_id = s.opp_id
LEFT JOIN shot own_shot ON own_shot.match_id = s.match_id AND own_shot.team_id = s.team_id
LEFT JOIN shot opp_shot ON opp_shot.match_id = s.match_id AND opp_shot.team_id = s.opp_id
LEFT JOIN passes own_pass ON own_pass.match_id = s.match_id AND own_pass.team_id = s.team_id
LEFT JOIN passes opp_pass ON opp_pass.match_id = s.match_id AND opp_pass.team_id = s.opp_id
LEFT JOIN actions own_act ON own_act.match_id = s.match_id AND own_act.team_id = s.team_id
LEFT JOIN moves own_mv ON own_mv.match_id = s.match_id AND own_mv.team_id = s.team_id
LEFT JOIN xt own_xt ON own_xt.match_id = s.match_id AND own_xt.team_id = s.team_id
LEFT JOIN hto own_hto ON own_hto.match_id = s.match_id AND own_hto.team_id = s.team_id`;
}

/** Per-shot xG of every team-match with at least one xG-bearing shot, for the TS probability step. */
export const SELECT_SHOT_XG_SQL = `SELECT match_id, team_id, xg FROM _t_shot WHERE xg IS NOT NULL ORDER BY match_id, team_id, event_id`;

export const SELECT_TEAM_MATCH_KEYS_SQL = `SELECT match_id, team_id, opp_id, own_goals_for FROM team_match`;

export interface ProbRow {
  matchId: number;
  teamId: number;
  win: number;
  draw: number;
  loss: number;
  xpts: number;
  xptsPoisson: number;
}

export function createProbTableSql(): string {
  return `CREATE TEMP TABLE _t_prob (match_id INTEGER, team_id INTEGER, p_win DOUBLE, p_draw DOUBLE,
    p_loss DOUBLE, xpts DOUBLE, xpts_poisson DOUBLE)`;
}

export function insertProbSql(batch: readonly ProbRow[]): string {
  const v = batch
    .map(
      (r) =>
        `(${r.matchId}, ${r.teamId}, ${r.win}, ${r.draw}, ${r.loss}, ${r.xpts}, ${r.xptsPoisson})`,
    )
    .join(',\n');
  return `INSERT INTO _t_prob VALUES ${v}`;
}

export const UPDATE_PROB_SQL = `UPDATE team_match SET p_win = p.p_win, p_draw = p.p_draw, p_loss = p.p_loss,
  xpts = p.xpts, xpts_poisson = p.xpts_poisson
FROM _t_prob p WHERE team_match.match_id = p.match_id AND team_match.team_id = p.team_id`;

/**
 * Season totals, with every ratio as sum(numerator) / sum(denominator) (a mean of per-match
 * ratios would let a 3-action match weigh as much as a 30-action one), plus league ranks.
 */
export const INSERT_TEAM_SEASON_SQL = `INSERT INTO team_season
WITH agg AS (
  SELECT m.comp_season, t.team_id,
    count(*)::INTEGER AS matches, sum(t.pts)::INTEGER AS pts, sum(t.gf)::INTEGER AS gf, sum(t.ga)::INTEGER AS ga,
    sum(t.own_goals_for)::INTEGER AS ogf, sum(t.own_goals_against)::INTEGER AS oga,
    sum(t.xg_for) AS xg_for, sum(t.xg_against) AS xg_against, sum(t.xpts) AS xpts, sum(t.xpts_poisson) AS xpts_poisson,
    sum(t.ppda_passes)::DOUBLE / NULLIF(sum(t.ppda_actions), 0) AS ppda,
    sum(t.final_third_passes)::DOUBLE / NULLIF(sum(t.final_third_passes) + sum(t.opp_final_third_passes), 0) AS field_tilt,
    sum(t.fwd_gain) / NULLIF(sum(t.move_distance), 0) AS directness,
    sum(t.npxg) / NULLIF(sum(t.np_shots), 0) AS npxg_per_shot,
    sum(t.xt_for) AS xt_for,
    sum(t.high_turnovers)::INTEGER AS high_turnovers, sum(t.high_turnover_shots)::INTEGER AS high_turnover_shots
  FROM team_match t JOIN matches m ON m.match_id = t.match_id
  GROUP BY m.comp_season, t.team_id
)
SELECT comp_season, team_id, matches, pts, gf, ga, ogf, oga, xg_for, xg_against, xpts, xpts_poisson,
  ppda, field_tilt, directness, npxg_per_shot, xt_for,
  rank() OVER (PARTITION BY comp_season ORDER BY pts DESC),
  CASE WHEN xg_for IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY xg_for DESC NULLS LAST) END,
  CASE WHEN xg_against IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY xg_against ASC NULLS LAST) END,
  CASE WHEN ppda IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY ppda ASC NULLS LAST) END,
  CASE WHEN xpts IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY xpts DESC NULLS LAST) END,
  CASE WHEN field_tilt IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY field_tilt DESC NULLS LAST) END,
  CASE WHEN directness IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY directness DESC NULLS LAST) END,
  CASE WHEN npxg_per_shot IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY npxg_per_shot DESC NULLS LAST) END,
  CASE WHEN xt_for IS NULL THEN NULL ELSE rank() OVER (PARTITION BY comp_season ORDER BY xt_for DESC NULLS LAST) END,
  high_turnovers, high_turnover_shots,
  rank() OVER (PARTITION BY comp_season ORDER BY high_turnovers / matches DESC),
  rank() OVER (PARTITION BY comp_season ORDER BY high_turnover_shots / matches DESC)
FROM agg`;

export function createKeyMetricSql(pairs: readonly (readonly [string, string])[]): string[] {
  const values = pairs.map(([g, m]) => `('${g}', '${m}')`).join(', ');
  return [
    `CREATE TEMP TABLE _t_key (grp VARCHAR, metric_id VARCHAR)`,
    ...(pairs.length > 0 ? [`INSERT INTO _t_key VALUES ${values}`] : []),
  ];
}

/**
 * Per team and position group: the minutes-weighted mean of its players' key-metric
 * percentiles. A player's score is the mean of the percentiles that exist for the group's key
 * metrics (polarity-adjusted upstream, so high = good); players with none (below the minutes
 * or pool bar) carry no weight. Weights are minutes for THIS team, so a player who moved
 * clubs counts for each in proportion to the time there.
 *
 * A group with position ratings (centre-backs and midfielders) is scored on each player's own
 * rating instead, so a player with no rating carries no weight there. A build without ratings
 * keeps the mean of the key metrics for every group.
 */
export function insertPositionStrengthSql(cfg: TeamMetricConfig): string {
  return `INSERT INTO position_strength
WITH pl AS (
  SELECT ps.comp_season, ps.team_id, ps.position_group, ps.player_id, ps.minutes,
         avg(psm.percentile) AS pct
  FROM player_season ps
  JOIN _t_key k ON k.grp = ps.position_group
  LEFT JOIN player_season_metric psm ON psm.comp_season = ps.comp_season
    AND psm.player_id = ps.player_id AND psm.metric_id = k.metric_id
  GROUP BY ps.comp_season, ps.team_id, ps.position_group, ps.player_id, ps.minutes
), rating AS (
  SELECT comp_season, player_id, score FROM player_rating WHERE is_primary
), rated_group AS (
  SELECT DISTINCT pl.comp_season, pl.position_group
  FROM pl JOIN rating r ON r.comp_season = pl.comp_season AND r.player_id = pl.player_id
), scored AS (
  SELECT pl.comp_season, pl.team_id, pl.position_group, pl.minutes,
    CASE WHEN g.position_group IS NULL THEN pl.pct ELSE r.score END AS pct
  FROM pl
  LEFT JOIN rated_group g ON g.comp_season = pl.comp_season AND g.position_group = pl.position_group
  LEFT JOIN rating r ON r.comp_season = pl.comp_season AND r.player_id = pl.player_id
), agg AS (
  SELECT comp_season, team_id, position_group,
    COALESCE(sum(minutes) FILTER (WHERE pct IS NOT NULL), 0) AS minutes,
    sum(pct * minutes) FILTER (WHERE pct IS NOT NULL) / NULLIF(sum(minutes) FILTER (WHERE pct IS NOT NULL), 0) AS wp
  FROM scored GROUP BY comp_season, team_id, position_group
)
SELECT comp_season, team_id, position_group,
  CASE WHEN minutes >= ${cfg.minGroupMinutes} THEN wp END, minutes
FROM agg`;
}
