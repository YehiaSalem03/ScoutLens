/**
 * SQL for the player metric tables (player_season, player_season_metric, player_vector,
 * heatmap_bins). Each statement is a pure string builder, so the whole transform is one
 * readable pipeline of temp tables run by apply.ts.
 *
 * Design position: the metrics live in SQL, once. A TypeScript twin of the percentile or
 * progressive rule would be a second definition that can drift from the one that fills the
 * database, so the unit tests run the SQL itself over hand-placed events instead.
 * Coordinates are in the ACTING team's frame (trap 1), which is what every player metric
 * needs: a player's own actions are always measured attacking left to right.
 */
import { PITCH_LENGTH, PITCH_WIDTH } from '../../standardise/geometry.ts';
import type { PlayerMetricConfig } from './config.ts';

/**
 * On-ball actions whose location counts as a "touch". Receipts and carries are left out on
 * purpose: a receive-carry-pass sequence is one touch, and counting all three would triple
 * it. The standardised events carry no pass subtype, so this is the cleanest unique set.
 */
export const TOUCH_TYPES = [
  'Pass',
  'Shot',
  'Dribble',
  'Miscontrol',
  'Dispossessed',
  'Clearance',
  'Interception',
  'Ball Recovery',
  'Block',
  'Goal Keeper',
] as const;

/** The penalty area as StatsBomb draws it: x from 102, y from 18 to 62. */
const BOX_X_MIN = 102;
const BOX_Y_MIN = 18;
const BOX_Y_MAX = 62;

/** The final third starts here. */
const FINAL_THIRD_X = 80;

/** Pass types that restart play. A pass of any other type, or of none, is open play. */
const SET_PIECE_PASS_TYPES = ['Corner', 'Free Kick', 'Throw-in', 'Goal Kick', 'Kick Off'] as const;

/** The loser's side of an aerial duel. */
const AERIAL_LOST = `type = 'Duel' AND duel_type = 'Aerial Lost'`;

/** Tackle outcomes that count as won. Only tackles carry an outcome on a Duel (aerials do not). */
const WON_OUTCOMES = `('Won', 'Success In Play', 'Success Out')`;

/** Tackles and interceptions that won the ball: the raw metrics and their possession-adjusted twins. */
const TACKLE_WON = `type = 'Duel' AND outcome IN ${WON_OUTCOMES}`;
const INTERCEPTION_WON = `type = 'Interception' AND outcome IN ${WON_OUTCOMES}`;

/**
 * Where a count query reads from and how it groups. The same metric definitions run three
 * ways, so a per-match or per-state count can never drift from the season total: per season
 * (`_ev`, `_shots`), per match (adds match_id) and per game state (`_ev_s` / `_shots_s`, which
 * carry the player's game state at the moment of each action).
 */
export interface CountSource {
  ev: string;
  shots: string;
  /** Grouping columns, always starting with comp_season, player_id. */
  keys: readonly string[];
}

const SEASON_SOURCE: CountSource = {
  ev: '_ev',
  shots: '_shots',
  keys: ['comp_season', 'player_id'],
};
const MATCH_SOURCE: CountSource = {
  ev: '_ev',
  shots: '_shots',
  keys: ['comp_season', 'player_id', 'match_id'],
};
const STATE_SOURCE: CountSource = {
  ev: '_ev_s',
  shots: '_shots_s',
  keys: ['comp_season', 'player_id', 'state'],
};

function countSqlFor(src: CountSource): Readonly<Record<string, string>> {
  const cols = (prefix = ''): string => src.keys.map((k) => `${prefix}${k}`).join(', ');
  const evCount = (where: string): string =>
    `SELECT ${cols()}, count(*)::DOUBLE AS total FROM ${src.ev} WHERE ${where} GROUP BY ${cols()}`;
  /** Shots a player's passes created, joined through shots.key_pass_id; keyed by the passer's row. */
  const assisted = (agg: string, where = 'TRUE'): string =>
    `SELECT ${cols('p.')}, ${agg}::DOUBLE AS total FROM ${src.shots} s JOIN ${src.ev} p ON p.event_id = s.key_pass_id WHERE ${where} GROUP BY ${cols('p.')}`;
  /** Open-play passes; the crossing and entry metrics count nothing from a restart. */
  const openPass = (where: string): string => evCount(`is_open_pass AND ${where}`);
  const shotAgg = (agg: string, where: string): string =>
    `SELECT ${cols()}, ${agg}::DOUBLE AS total FROM ${src.shots} WHERE ${where} GROUP BY ${cols()}`;
  /** Sum of the VAEP value of the player's actions, all of them or one profile group; empty without the VAEP models. */
  const vaepSum = (group?: string): string =>
    `SELECT ${cols()}, sum(vaep)::DOUBLE AS total FROM ${src.ev} WHERE vaep IS NOT NULL${group ? ` AND vaep_group = '${group}'` : ''} GROUP BY ${cols()}`;
  /** A count scaled by the player's possession factor (`_padj`, one per competition-season and player). */
  const possessionAdjusted = (where: string): string =>
    `SELECT ${cols('t.')}, (t.total * f.factor)::DOUBLE AS total FROM (${evCount(where)}) t JOIN _padj f ON f.comp_season = t.comp_season AND f.player_id = t.player_id`;
  /** An aggregate over one of the prepared per-match temp tables (`_poss`, `_sca`, `_chain`). */
  const tableAgg = (table: string, agg: string, where = 'TRUE'): string =>
    `SELECT ${cols()}, ${agg}::DOUBLE AS total FROM ${table} WHERE ${where} GROUP BY ${cols()}`;
  /** An aggregate over the matches the player was on the pitch for (`_poss`). */
  const possessionAgg = (agg: string): string => tableAgg('_poss', agg);
  /** Shots a goalkeeper FACED: the same grouping with the keeper (from the freeze frame) as the player. */
  const faced = (agg: string, where: string): string => {
    const asKeeper = (k: string): string => (k === 'player_id' ? 'gk_id' : k);
    const sel = src.keys.map((k) => (k === 'player_id' ? 'gk_id AS player_id' : k)).join(', ');
    return `SELECT ${sel}, ${agg}::DOUBLE AS total FROM ${src.shots} WHERE gk_id IS NOT NULL AND ${where} GROUP BY ${src.keys.map(asKeeper).join(', ')}`;
  };
  return {
    np_goals: shotAgg('count(*)', 'is_goal AND NOT is_penalty'),
    np_shots: shotAgg('count(*)', 'NOT is_penalty'),
    npxg: shotAgg('sum(xg)', 'NOT is_penalty'),
    shot_placement: shotAgg('sum(xgot - xg)', 'NOT is_penalty AND xgot IS NOT NULL'),
    gk_goals_prevented: faced(
      'sum(xgot - CASE WHEN is_goal THEN 1.0 ELSE 0.0 END)',
      'NOT is_penalty AND xgot IS NOT NULL',
    ),
    xa: assisted('sum(s.xg)'),
    key_passes: assisted('count(*)'),
    assists: assisted('count(*)', 's.is_goal'),
    box_touches: evCount(
      `is_touch AND x >= ${BOX_X_MIN} AND y BETWEEN ${BOX_Y_MIN} AND ${BOX_Y_MAX}`,
    ),
    dribbles_completed: evCount(`type = 'Dribble' AND outcome = 'Complete'`),
    dribbles_attempted: evCount(`type = 'Dribble'`),
    progressive_passes: evCount('is_prog_pass'),
    progressive_carries: evCount('is_prog_carry'),
    passes_attempted: evCount(`type = 'Pass' AND outcome <> 'Injury Clearance'`),
    passes_completed: evCount(`type = 'Pass' AND outcome = 'Complete'`),
    passes_attempted_under_pressure: evCount(
      `type = 'Pass' AND outcome <> 'Injury Clearance' AND under_pressure`,
    ),
    passes_completed_under_pressure: evCount(
      `type = 'Pass' AND outcome = 'Complete' AND under_pressure`,
    ),
    vaep: vaepSum(),
    vaep_pass: vaepSum('pass'),
    vaep_carry: vaepSum('carry'),
    vaep_dribble: vaepSum('dribble'),
    vaep_shot: vaepSum('shot'),
    vaep_defend: vaepSum('defend'),
    xt_added: `SELECT ${cols()}, sum(xt_added)::DOUBLE AS total FROM ${src.ev} WHERE type IN ('Pass', 'Carry') GROUP BY ${cols()}`,
    // duel_type is 'Tackle' or 'Aerial Lost'. A NULL duel_type (older data, or a provider without
    // the field) falls back to the old rule: only a tackle carries an outcome on a Duel.
    tackles: evCount(
      `type = 'Duel' AND (duel_type = 'Tackle' OR (duel_type IS NULL AND outcome IS NOT NULL))`,
    ),
    tackles_won: evCount(TACKLE_WON),
    interceptions: evCount(INTERCEPTION_WON),
    blocks: evCount(`type = 'Block'`),
    clearances: evCount(`type = 'Clearance'`),
    ball_recoveries: evCount(`type = 'Ball Recovery'`),
    pressures: evCount(`type = 'Pressure'`),
    // StatsBomb flags a pressure within 5 seconds of the team losing the ball as a counterpress.
    counterpressures: evCount(`type = 'Pressure' AND counterpress`),
    fouls_committed: evCount(`type = 'Foul Committed'`),
    fouls_won: evCount(`type = 'Foul Won'`),
    dispossessed: evCount(`type = 'Dispossessed'`),
    miscontrols: evCount(`type = 'Miscontrol'`),
    dribbled_past: evCount(`type = 'Dribbled Past'`),
    gk_actions: evCount(`type = 'Goal Keeper'`),
    // An aerial duel has two sides: the winner's action carries aerial_won, the loser's is a Duel
    // of type 'Aerial Lost'. On StatsBomb data the two counts match across a match, one for one.
    aerials_won: evCount('aerial_won'),
    aerials_lost: evCount(AERIAL_LOST),
    aerial_duels: evCount(`aerial_won OR (${AERIAL_LOST})`),
    // Possession-adjusted: the raw count times the player's factor from `_padj`, so per-match totals
    // add up to the season total and the split-half reliability reads the same rows.
    tackles_won_padj: possessionAdjusted(TACKLE_WON),
    interceptions_padj: possessionAdjusted(INTERCEPTION_WON),
    // The weighted share is 100 x these two: minutes x share and minutes, per match played.
    possession_share_minutes: possessionAgg('sum(minutes * share)'),
    possession_minutes: possessionAgg('sum(minutes)'),
    // Crossing and entry passes: open play only, entries completed from outside the zone.
    crosses: openPass(`pass_cross AND outcome <> 'Injury Clearance'`),
    crosses_completed: openPass(`pass_cross AND outcome = 'Complete'`),
    cut_backs: openPass(`pass_cut_back AND outcome <> 'Injury Clearance'`),
    // A far-post cross travels far enough to carry the switch flag, but it is counted as a cross only.
    switches: openPass(`pass_switch AND NOT pass_cross AND outcome = 'Complete'`),
    passes_into_box: openPass(`enters_box AND outcome = 'Complete'`),
    passes_into_final_third: openPass(`enters_final_third AND outcome = 'Complete'`),
    // Chance creation, from the credited rows in `_sca` and `_chain` (CREATE_CREATION_SQL).
    sca: tableAgg('_sca', 'count(*)'),
    gca: tableAgg('_sca', 'count(*)', 'is_goal'),
    xg_chain: tableAgg('_chain', 'sum(xg)'),
    xg_buildup: tableAgg('_chain', 'sum(xg)', 'buildup'),
  };
}

/**
 * One query per count metric (published or support), each returning
 * (comp_season, player_id, total) for players with at least one such action. Zero-fill and
 * the unavailable-model NULLs are applied later, in the metric table.
 */
export const COUNT_SQL: Readonly<Record<string, string>> = countSqlFor(SEASON_SOURCE);

/** The same queries per match: (comp_season, player_id, match_id, total). */
export const MATCH_COUNT_SQL: Readonly<Record<string, string>> = countSqlFor(MATCH_SOURCE);

/** The same queries per game state: (comp_season, player_id, state, total), over `_ev_s` / `_shots_s`. */
export const STATE_COUNT_SQL: Readonly<Record<string, string>> = countSqlFor(STATE_SOURCE);

const list = (items: readonly string[]): string => items.map((i) => `'${i}'`).join(', ');

/**
 * Every player event with the Wyscout progressive flags and heatmap bin precomputed.
 *
 * Progressive: gain = distance to the goal centre at the start minus at the end, compared
 * with a threshold chosen by which halves the move starts and ends in. A throw-in is the
 * FIRST pass of a possession whose play pattern is "From Throw In" (the pattern is
 * possession-wide, so excluding every such pass would drop whole attacks).
 */
export function createEvSql(cfg: PlayerMetricConfig): string {
  const half = PITCH_LENGTH / 2;
  const goalY = PITCH_WIDTH / 2;
  const nx = Math.round(PITCH_LENGTH / cfg.binYards);
  const ny = Math.round(PITCH_WIDTH / cfg.binYards);
  const dist = (x: string, y: string): string =>
    `sqrt(pow(${PITCH_LENGTH} - ${x}, 2) + pow(${goalY} - ${y}, 2))`;
  return `CREATE TEMP TABLE _ev AS
WITH base AS (
  SELECT m.comp_season, e.player_id, e.match_id, e.event_id, e.type, e.outcome, e.x, e.y,
         e.end_x, e.end_y, e.xt_added, e.duel_type, COALESCE(e.under_pressure, FALSE) AS under_pressure,
         COALESCE(e.aerial_won, FALSE) AS aerial_won, COALESCE(e.counterpress, FALSE) AS counterpress,
         e.pass_type, COALESCE(e.pass_cross, FALSE) AS pass_cross,
         COALESCE(e.pass_cut_back, FALSE) AS pass_cut_back, COALESCE(e.pass_switch, FALSE) AS pass_switch,
         av.vaep, av.action_group AS vaep_group,
         COALESCE(e.type = 'Pass' AND e.play_pattern = 'From Throw In'
          AND row_number() OVER (PARTITION BY e.match_id, e.possession, e.type ORDER BY e.idx) = 1, FALSE) AS is_throw_in
  FROM events e JOIN matches m ON m.match_id = e.match_id
  LEFT JOIN action_value av ON av.event_id = e.event_id
  WHERE e.player_id IS NOT NULL
), geo AS (
  SELECT *,
    CASE WHEN x IS NULL OR y IS NULL OR end_x IS NULL OR end_y IS NULL THEN NULL
         ELSE ${dist('x', 'y')} - ${dist('end_x', 'end_y')} END AS gain,
    CASE WHEN x < ${half} AND end_x < ${half} THEN ${cfg.progressiveYards.own}
         WHEN x < ${half} AND end_x >= ${half} THEN ${cfg.progressiveYards.cross}
         WHEN x >= ${half} AND end_x >= ${half} THEN ${cfg.progressiveYards.opp} END AS need
  FROM base
)
SELECT comp_season, player_id, match_id, event_id, type, outcome, x, y, xt_added, vaep, vaep_group, duel_type, under_pressure,
  aerial_won, counterpress, pass_cross, pass_cut_back, pass_switch,
  COALESCE(type = 'Pass' AND COALESCE(pass_type, '') NOT IN (${list(SET_PIECE_PASS_TYPES)}), FALSE) AS is_open_pass,
  -- Geometry only: started outside the zone and ended inside it. A missing point is never an entry.
  COALESCE(x IS NOT NULL AND y IS NOT NULL
    AND NOT (x >= ${BOX_X_MIN} AND y BETWEEN ${BOX_Y_MIN} AND ${BOX_Y_MAX})
    AND end_x >= ${BOX_X_MIN} AND end_y BETWEEN ${BOX_Y_MIN} AND ${BOX_Y_MAX}, FALSE) AS enters_box,
  COALESCE(x < ${FINAL_THIRD_X} AND end_x >= ${FINAL_THIRD_X}, FALSE) AS enters_final_third,
  COALESCE(type = 'Pass' AND outcome = 'Complete' AND NOT is_throw_in AND gain >= need, FALSE) AS is_prog_pass,
  COALESCE(type = 'Carry' AND gain >= need, FALSE) AS is_prog_carry,
  (type IN (${list(TOUCH_TYPES)}) AND x IS NOT NULL) AS is_touch,
  LEAST(GREATEST(floor(x / ${cfg.binYards})::INTEGER, 0), ${nx - 1}) AS bin_x,
  LEAST(GREATEST(floor(y / ${cfg.binYards})::INTEGER, 0), ${ny - 1}) AS bin_y
FROM geo`;
}

/**
 * The possession context of the possession adjustment, as two temp tables.
 *
 * `_poss`: one row per match a player was on the pitch for, with their team's share of the passes in it
 * (the match screen's possession: passes other than injury clearances, periods 1 to 4). `_padj`: one row
 * per competition-season and player, with that share weighted by the minutes played in each match (not
 * the team's season average, so a player who only played the low-possession games is read as such) and
 * the factor 2 / (1 + e^(-slope x (p - centre))) of it, p in percent.
 */
export function createPossessionSql(cfg: PlayerMetricConfig): string[] {
  const { centre, slope } = cfg.possessionAdjustment;
  return [
    `CREATE TEMP TABLE _poss AS
WITH passes AS (
  SELECT match_id, team_id,
    count(*) FILTER (WHERE type = 'Pass' AND COALESCE(outcome, '') <> 'Injury Clearance') AS n
  FROM events WHERE period <= 4 GROUP BY match_id, team_id
), share AS (
  SELECT match_id, team_id, n::DOUBLE / NULLIF(sum(n) OVER (PARTITION BY match_id), 0) AS share
  FROM passes
)
SELECT m.comp_season, pm.match_id, pm.player_id, pm.minutes, s.share
FROM player_match pm
JOIN matches m ON m.match_id = pm.match_id
JOIN share s ON s.match_id = pm.match_id AND s.team_id = pm.team_id
WHERE COALESCE(pm.minutes, 0) > 0 AND s.share IS NOT NULL`,
    `CREATE TEMP TABLE _padj AS
SELECT comp_season, player_id, p,
  2.0 / (1.0 + exp(-${slope} * (p - ${centre}))) AS factor
FROM (
  SELECT comp_season, player_id, 100.0 * sum(minutes * share) / sum(minutes) AS p
  FROM _poss GROUP BY comp_season, player_id
)`,
  ];
}

/**
 * The two actions FBref counts as shot-creating: completed passes (live or dead ball), completed
 * take-ons, fouls won, an earlier shot, and tackles or interceptions that won the ball.
 */
const SCA_ACTION = `(type = 'Pass' AND outcome = 'Complete') OR (type = 'Dribble' AND outcome = 'Complete')
    OR type IN ('Foul Won', 'Shot') OR (type IN ('Duel', 'Interception') AND outcome IN ${WON_OUTCOMES})`;

/**
 * On-ball actions that count as taking part in a possession for xG chain. A ball receipt alone does
 * not: every pass has one, and counting it would put a shooter who only received the ball in the
 * build-up of a move they did nothing else in.
 */
const CHAIN_ACTION_TYPES = [
  'Pass',
  'Carry',
  'Dribble',
  'Shot',
  'Foul Won',
  'Interception',
  'Ball Recovery',
  'Duel',
  'Miscontrol',
  'Clearance',
  'Block',
  'Goal Keeper',
  'Dispossessed',
] as const;

/**
 * Chance creation as two temp tables of credited rows, one row per credit.
 *
 * `_sca`: for every shot (penalties included, as FBref counts them; the shoot-out is not in `shots`),
 * the shooting team's last two shot-creating actions before it in the same possession, each credited
 * to whoever made it; `is_goal` marks the goal-creating ones. One action can create several shots
 * (a pass before a shot and its rebound).
 *
 * `_chain`: for every possession that ended in at least one non-penalty shot with an xG, one row per
 * player of the shooting team who made an on-ball action in it, carrying the possession's summed xG
 * (xG chain). `buildup` is true when the player did something other than take a shot, make a key
 * pass or carry the ball in that possession (xG buildup). Carries are left out because nearly every
 * shooter carries before shooting, which would make most shots count as their own buildup.
 */
export const CREATE_CREATION_SQL: readonly string[] = [
  `CREATE TEMP TABLE _sca AS
WITH shot_ev AS (
  SELECT e.match_id, e.possession, e.team_id, e.idx, s.event_id AS shot_id, s.is_goal
  FROM shots s JOIN events e ON e.event_id = s.event_id
  WHERE e.possession IS NOT NULL
), actions AS (
  SELECT match_id, possession, team_id, idx, player_id
  FROM events WHERE player_id IS NOT NULL AND (${SCA_ACTION})
), ranked AS (
  SELECT a.match_id, a.player_id, s.is_goal,
    row_number() OVER (PARTITION BY s.shot_id ORDER BY a.idx DESC) AS k
  FROM shot_ev s
  JOIN actions a ON a.match_id = s.match_id AND a.possession = s.possession
    AND a.team_id = s.team_id AND a.idx < s.idx
)
SELECT m.comp_season, r.match_id, r.player_id, r.is_goal
FROM ranked r JOIN matches m ON m.match_id = r.match_id
WHERE r.k <= 2`,
  `CREATE TEMP TABLE _chain AS
WITH shot_ev AS (
  SELECT e.match_id, e.possession, e.team_id, s.event_id, s.key_pass_id, s.xg, s.is_penalty
  FROM shots s JOIN events e ON e.event_id = s.event_id
  WHERE e.possession IS NOT NULL
), poss AS (
  SELECT match_id, possession, team_id, sum(xg) AS xg
  FROM shot_ev WHERE NOT is_penalty AND xg IS NOT NULL
  GROUP BY match_id, possession, team_id
), not_buildup AS (
  SELECT event_id FROM shot_ev
  UNION SELECT key_pass_id FROM shot_ev WHERE key_pass_id IS NOT NULL
), took_part AS (
  SELECT e.match_id, e.possession, e.team_id, e.player_id, bool_or(nb.event_id IS NULL AND e.type <> 'Carry') AS buildup
  FROM events e
  JOIN poss p ON p.match_id = e.match_id AND p.possession = e.possession AND p.team_id = e.team_id
  LEFT JOIN not_buildup nb ON nb.event_id = e.event_id
  WHERE e.player_id IS NOT NULL AND e.type IN (${list(CHAIN_ACTION_TYPES)})
  GROUP BY e.match_id, e.possession, e.team_id, e.player_id
)
SELECT m.comp_season, t.match_id, t.player_id, p.xg, t.buildup
FROM took_part t
JOIN poss p ON p.match_id = t.match_id AND p.possession = t.possession AND p.team_id = t.team_id
JOIN matches m ON m.match_id = t.match_id`,
];

export const CREATE_SHOTS_SQL = `CREATE TEMP TABLE _shots AS
SELECT m.comp_season, s.match_id, s.player_id, s.event_id, s.key_pass_id, s.is_goal, s.is_penalty, s.xg,
       s.xgot, s.gk_id
FROM shots s JOIN matches m ON m.match_id = s.match_id`;

/**
 * One player_season row per (comp_season, player, team) with at least one minute. The
 * position group is the season mode by minutes over ALL the player's teams that season, and
 * age is measured at the first match of the competition season.
 */
export const INSERT_PLAYER_SEASON_SQL = `INSERT INTO player_season
  (comp_season, player_id, team_id, minutes, matches, position_group, age_at_start)
WITH team_rows AS (
  SELECT m.comp_season, pm.player_id, pm.team_id,
         sum(COALESCE(pm.minutes, 0)) AS minutes,
         (count(*) FILTER (WHERE COALESCE(pm.minutes, 0) > 0))::INTEGER AS n_matches
  FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
  GROUP BY m.comp_season, pm.player_id, pm.team_id
  HAVING sum(COALESCE(pm.minutes, 0)) > 0
), spell AS (
  SELECT m.comp_season, s.player_id, s.position_group, sum(s.minutes) AS minutes,
         min(m.match_date) AS first_date, min(m.match_id) AS first_match
  FROM player_match_position s JOIN matches m ON m.match_id = s.match_id
  WHERE s.position_group IS NOT NULL
  GROUP BY m.comp_season, s.player_id, s.position_group
), season_mode AS (
  SELECT comp_season, player_id, position_group FROM spell
  QUALIFY row_number() OVER (PARTITION BY comp_season, player_id
          ORDER BY minutes DESC, first_date, first_match, position_group) = 1
), season_start AS (
  SELECT comp_season, min(match_date) AS start_date FROM matches GROUP BY comp_season
)
SELECT t.comp_season, t.player_id, t.team_id, t.minutes, t.n_matches, sm.position_group,
  CASE WHEN p.birth_date IS NULL THEN NULL
       ELSE date_diff('day', p.birth_date, ss.start_date) / 365.25 END
FROM team_rows t
LEFT JOIN season_mode sm ON sm.comp_season = t.comp_season AND sm.player_id = t.player_id
LEFT JOIN players p ON p.player_id = t.player_id
LEFT JOIN season_start ss ON ss.comp_season = t.comp_season`;

/** Per (comp_season, player): total minutes over all teams and whether they clear the per-90 bar. */
export function createSeasonSql(cfg: PlayerMetricConfig): string {
  return `CREATE TEMP TABLE _season AS
SELECT ps.comp_season, ps.player_id, sum(ps.minutes) AS minutes,
  any_value(ps.position_group) AS position_group,
  sum(ps.minutes) >= CASE c.kind WHEN 'tournament' THEN ${cfg.minMinutesTournament}
                                 ELSE ${cfg.minMinutesLeague} END AS eligible
FROM player_season ps JOIN competitions c ON c.comp_season = ps.comp_season
GROUP BY ps.comp_season, ps.player_id, c.kind`;
}

export interface CatalogRow {
  id: string;
  ord: number;
  kind: string;
  polarity: string;
  groups: readonly string[];
  num: string | null;
  den: string | null;
  minAttempts: number;
  needs: string | null;
  inVector: boolean;
}

const lit = (v: string | null): string => (v === null ? 'NULL' : `'${v}'`);

/** The catalog as a temp table, so the SQL joins it instead of generating one query per metric. */
export function createCatalogSql(rows: readonly CatalogRow[]): string[] {
  const values = rows
    .map(
      (r) =>
        `('${r.id}', ${r.ord}, '${r.kind}', '${r.polarity}', [${list(r.groups)}]::VARCHAR[], ${lit(r.num)}, ${lit(r.den)}, ${r.minAttempts}, ${lit(r.needs)}, ${r.inVector})`,
    )
    .join(',\n');
  return [
    `CREATE TEMP TABLE _catalog (metric_id VARCHAR, ord INTEGER, kind VARCHAR, polarity VARCHAR,
      grp VARCHAR[], num VARCHAR, den VARCHAR, min_attempts INTEGER, needs VARCHAR, in_vector BOOLEAN)`,
    `INSERT INTO _catalog VALUES ${values}`,
  ];
}

export function createTotalsSql(
  ids: readonly string[],
  table = '_totals',
  sqlById: Readonly<Record<string, string>> = COUNT_SQL,
): string {
  return `CREATE TEMP TABLE ${table} AS\n${ids
    .map((id) => {
      const sql = sqlById[id];
      if (!sql) throw new Error(`no COUNT_SQL for metric ${id}`);
      return `SELECT '${id}' AS metric_id, t.* FROM (${sql}) t`;
    })
    .join('\nUNION ALL\n')}`;
}

/**
 * Totals, per-90 and the ranking value `v` for every player x catalog metric.
 * `v` is per-90 for count metrics and the percentage for rate metrics; it is NULL when the
 * player has too few minutes (or a rate has too few attempts), which keeps them out of the
 * percentile pool as well as unranked.
 */
export function createMetricSql(available: { xg: boolean; xt: boolean; vaep?: boolean }): string {
  return `CREATE TEMP TABLE _metric AS
WITH j AS (
  SELECT s.comp_season, s.player_id, s.position_group, s.minutes, s.eligible,
         c.metric_id, c.ord, c.kind, c.polarity, c.min_attempts, c.needs, c.in_vector,
         COALESCE(list_contains(c.grp, s.position_group), FALSE) AS applicable,
         t.total AS t_total, tn.total AS t_num, td.total AS t_den
  FROM _season s CROSS JOIN _catalog c
  LEFT JOIN _totals t ON t.comp_season = s.comp_season AND t.player_id = s.player_id AND t.metric_id = c.metric_id
  LEFT JOIN _totals tn ON tn.comp_season = s.comp_season AND tn.player_id = s.player_id AND tn.metric_id = c.num
  LEFT JOIN _totals td ON td.comp_season = s.comp_season AND td.player_id = s.player_id AND td.metric_id = c.den
), tot AS (
  SELECT *,
    CASE WHEN kind = 'rate' THEN CASE WHEN COALESCE(t_den, 0) > 0 THEN 100.0 * COALESCE(t_num, 0) / t_den END
         WHEN needs = 'xg' AND NOT ${available.xg} THEN NULL
         WHEN needs = 'xt' AND NOT ${available.xt} THEN NULL
         WHEN needs = 'vaep' AND NOT ${available.vaep ?? false} THEN NULL
         ELSE COALESCE(t_total, 0) END AS total
  FROM j
)
SELECT *,
  CASE WHEN kind = 'per90' AND eligible AND total IS NOT NULL THEN total * 90.0 / minutes END AS per90,
  CASE WHEN kind = 'per90' THEN CASE WHEN eligible AND total IS NOT NULL THEN total * 90.0 / minutes END
       WHEN eligible AND COALESCE(t_den, 0) >= min_attempts THEN total END AS v
FROM tot`;
}

/**
 * Percentile = (below + 0.5 x ties) / n x 100, where ties include the player. `lower_better`
 * metrics rank on the negated value, so a HIGH percentile always means GOOD (neutral metrics
 * rank by raw value). NULL when the value is missing, the metric is not ranked for the group,
 * or the pool is under minPoolSize.
 */
export function insertMetricSql(cfg: PlayerMetricConfig): string {
  return `INSERT INTO player_season_metric
  (comp_season, player_id, metric_id, total, per90, percentile, pool_size)
WITH ranked AS (
  SELECT comp_season, player_id, position_group, metric_id, applicable, total, per90, v,
    count(v) OVER (PARTITION BY comp_season, position_group, metric_id) AS n,
    rank() OVER (PARTITION BY comp_season, position_group, metric_id
      ORDER BY CASE WHEN polarity = 'lower_better' THEN -v ELSE v END NULLS LAST) AS rk,
    count(*) OVER (PARTITION BY comp_season, position_group, metric_id, v) AS ties
  FROM _metric
)
SELECT comp_season, player_id, metric_id, total, per90,
  CASE WHEN v IS NOT NULL AND applicable AND position_group IS NOT NULL AND n >= ${cfg.minPoolSize}
       THEN ((rk - 1) + 0.5 * ties) / n * 100.0 END,
  CASE WHEN position_group IS NULL THEN 0 ELSE n::INTEGER END
FROM ranked`;
}

/**
 * z-scores of each player's per-90 metrics, pooled over every loaded competition-season of
 * the position group (population sd; a zero-variance dimension is 0, not NaN). Dimension
 * order is the catalog order of vectorMetricIds(group).
 */
export const INSERT_VECTOR_SQL = `INSERT INTO player_vector (comp_season, player_id, position_group, z)
SELECT comp_season, player_id, position_group, list(z ORDER BY ord) AS z
FROM (
  SELECT comp_season, player_id, position_group, ord,
    CASE WHEN sd = 0 THEN 0.0 ELSE (per90 - mean) / sd END AS z
  FROM (
    SELECT *, avg(per90) OVER (PARTITION BY position_group, metric_id) AS mean,
              stddev_pop(per90) OVER (PARTITION BY position_group, metric_id) AS sd
    FROM _metric
    WHERE eligible AND applicable AND in_vector AND kind = 'per90' AND per90 IS NOT NULL AND position_group IS NOT NULL
  )
)
GROUP BY comp_season, player_id, position_group`;

export const INSERT_HEATMAP_SQL = `INSERT INTO heatmap_bins (comp_season, player_id, bx, "by", touches)
SELECT comp_season, player_id, bin_x, bin_y, count(*)::INTEGER
FROM _ev
WHERE is_touch AND (comp_season, player_id) IN (SELECT comp_season, player_id FROM _season)
GROUP BY comp_season, player_id, bin_x, bin_y`;
