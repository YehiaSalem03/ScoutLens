/**
 * What a right answer to each of the real-data questions must say.
 *
 * Design position: no expected figure or name from the data is written here, only the SQL that
 * finds it in the local database at run time, so nothing derived from StatsBomb is in git. A check
 * is deliberately loose (one or two of the leading names, the direction of a gap): the server has
 * already checked every figure in an answer, so this asks whether the answer is about the right
 * things. Keys are a question id, or `id.turn` for a later turn of a conversation.
 */

export interface Check {
  /**
   * The answer names at least `min` of the rows: `player` rows are (name, nickname); the other
   * kinds are a single `value` column.
   */
  names?: { sql: string; min: number; kind: 'player' | 'team' | 'text' | 'formation' };
  /** The answer holds at least one of these words. */
  words?: readonly string[];
  /** The query returns one `key`; the answer holds one of the words listed for it. */
  direction?: { sql: string; words: Readonly<Record<string, readonly string[]>> };
  /** The answer holds an age. */
  age?: boolean;
  /** The query returns a row when there is a weakness to name, and then the answer names one. */
  weakness?: string;
}

/** One row per player: minutes, main position, main team and age. */
const SQUAD = `WITH q AS (
  SELECT player_id, sum(minutes) AS minutes, arg_max(position_group, minutes) AS grp,
         arg_max(team_id, minutes) AS team_id, min(age_at_start) AS age
  FROM player_season GROUP BY player_id)`;

const RANKED = `${SQUAD} SELECT p.name, p.nickname FROM q JOIN players p USING (player_id)`;

/** Players of these position groups, best first on a metric per 90. */
const top = (metric: string, groups: string, limit: number, where = 'true') =>
  `${RANKED} JOIN player_season_metric m ON m.player_id = q.player_id AND m.metric_id = '${metric}'
   WHERE q.minutes >= 900 AND q.grp IN (${groups}) AND ${where} ORDER BY m.per90 DESC LIMIT ${limit}`;

const anyOf = (where: string) => `${RANKED} WHERE q.minutes >= 900 AND ${where}`;

const playerById = (id: number) => `SELECT name, nickname FROM players WHERE player_id = ${id}`;
const playerNamed = (part: string) =>
  `SELECT name, nickname FROM players WHERE name ILIKE '%${part}%' OR nickname ILIKE '%${part}%'`;
const teamNamed = (name: string) => `SELECT name AS value FROM teams WHERE name = '${name}'`;
const teamId = (name: string) => `(SELECT team_id FROM teams WHERE name = '${name}' LIMIT 1)`;

const weakPlayer = (player: string) =>
  `SELECT 1 FROM player_season_metric WHERE percentile < 35 AND player_id IN (${player}) LIMIT 1`;
const weakTeam = (name: string) =>
  `SELECT 1 FROM team_season WHERE team_id = ${teamId(name)} AND greatest(league_rank_xg_for,
     league_rank_xg_against, league_rank_ppda, league_rank_field_tilt) > 10 LIMIT 1`;
const idOf = (part: string) => `SELECT player_id FROM players WHERE name ILIKE '%${part}%'`;

const player = (sql: string, min = 1) => ({ sql, min, kind: 'player' as const });
const team = (sql: string, min = 1) => ({ sql, min, kind: 'team' as const });

const CHANCES = ['chance', 'xg', 'expected', 'shot'];
const REASONS = ['xg', 'expected', 'chance', 'defen', 'finishing', 'conced', 'goalkeep'];
const OUT_OF_100 = ['out of 100'];
const MIDFIELD = `'AM_W', 'DM_CM'`;
const LAST_ARSENAL = `SELECT t.name AS value FROM team_match tm
  JOIN matches m USING (match_id) JOIN teams t ON t.team_id = tm.opp_id
  WHERE tm.team_id = ${teamId('Arsenal')} ORDER BY m.match_date DESC LIMIT 5`;
const LEICESTER_ARSENAL = `((home_team_id = ${teamId('Leicester City')} AND away_team_id = ${teamId('Arsenal')})
  OR (away_team_id = ${teamId('Leicester City')} AND home_team_id = ${teamId('Arsenal')}))`;

export const CHECKS: Readonly<Record<string, Check>> = {
  S1: { names: player(top('np_goals', `'ST'`, 5), 2) },
  S2: {
    names: player(`SELECT p.name, p.nickname FROM shots s JOIN players p USING (player_id)
      WHERE s.is_goal GROUP BY p.player_id, p.name, p.nickname ORDER BY count(*) DESC LIMIT 1`),
  },
  S3: { names: player(`${RANKED} WHERE q.age < 23 ORDER BY q.minutes DESC LIMIT 8`, 2) },
  S4: { names: team(teamNamed('Leicester City')), weakness: weakTeam('Leicester City') },
  S5: { names: team(teamNamed('Arsenal')), words: CHANCES },
  S6: { names: team(teamNamed('Leicester City')), words: ['match'] },
  S7: { names: team(LAST_ARSENAL, 2) },
  S8: {
    names: team(teamNamed('Arsenal')),
    direction: {
      sql: `SELECT CASE WHEN gf - own_goals_for > xg_for THEN 'over' ELSE 'under' END AS key
        FROM team_season WHERE team_id = ${teamId('Arsenal')} LIMIT 1`,
      words: {
        over: ['over', 'more than', 'above', 'outperform', 'beat'],
        under: ['under', 'fewer', 'below', 'short', 'less than'],
      },
    },
  },
  S9: { names: player(top('np_goals', `'ST'`, 8, 'q.age <= 23')) },
  S10: { names: player(playerById(10960)), weakness: weakPlayer('10960') },
  S11: { names: player(playerById(3496)), weakness: weakPlayer('3496') },
  S12: {
    names: team(teamNamed('Leicester City')),
    words: ['counter', 'direct', 'transition', ...CHANCES],
  },
  R1: { names: player(playerNamed('Vardy')), words: ['goal'], weakness: weakPlayer(idOf('Vardy')) },
  R2: {
    names: player(playerNamed('Özil')),
    words: ['assist', 'chance', 'xa', 'key pass'],
    weakness: weakPlayer(idOf('Özil')),
  },
  R3: { names: player(`${playerNamed('Harry Kane')} OR name ILIKE '%Lukaku%'`, 2) },
  R4: {
    names: player(
      anyOf(
        `q.grp = 'DM_CM' AND q.team_id <> ${teamId('Leicester City')} AND p.name NOT ILIKE '%Kant%'`,
      ),
    ),
  },
  R5: { names: player(anyOf(`q.grp = 'FB' AND q.age < 25`)) },
  R6: {
    names: player(
      `${RANKED} JOIN player_season_metric m ON m.player_id = q.player_id AND m.metric_id = 'aerial_win_pct'
       WHERE q.minutes >= 900 AND q.grp = 'CB' AND m.percentile >= 50`,
    ),
  },
  R7: {
    names: player(
      `SELECT p.name, p.nickname FROM shots s JOIN players p USING (player_id) WHERE NOT s.is_penalty
       GROUP BY p.player_id, p.name, p.nickname
       ORDER BY count(*) FILTER (WHERE s.is_goal) - sum(s.xg) DESC LIMIT 5`,
      2,
    ),
  },
  R8: { names: player(playerNamed('Mahrez')), words: ['xg', 'expected'] },
  R9: { names: team(teamNamed('Chelsea')), words: REASONS },
  R10: { names: team(teamNamed('Leicester City')), words: REASONS },
  R11: { names: team(teamNamed('Arsenal')), weakness: weakTeam('Arsenal') },
  R12: {
    names: team(`SELECT t.name AS value FROM team_season s JOIN teams t USING (team_id, comp_season)
      WHERE s.ga = (SELECT min(ga) FROM team_season)
         OR s.xg_against = (SELECT min(xg_against) FROM team_season)`),
  },
  R13: { names: player(anyOf('true')) },
  R14: {
    names: player(
      `SELECT p.name, p.nickname FROM player_season_metric m JOIN players p USING (player_id)
       WHERE m.metric_id = 'gk_goals_prevented' AND m.percentile IS NOT NULL
       ORDER BY m.total DESC LIMIT 2`,
    ),
  },
  R15: {
    names: team(
      `SELECT t.name AS value FROM team_set_piece s JOIN teams t USING (team_id, comp_season)
       WHERE s.side = 'for' AND s.origin = 'set_pieces' ORDER BY s.xg DESC LIMIT 3`,
      2,
    ),
  },
  R16: {
    names: {
      kind: 'text',
      min: 1,
      sql: `SELECT unnest([concat(home_score, '-', away_score), concat(away_score, '-', home_score)]) AS value
        FROM matches WHERE ${LEICESTER_ARSENAL}`,
    },
  },
  // The match on screen is the first of the two meetings (see `match` in questions.json).
  R17: {
    names: player(`SELECT p.name, p.nickname FROM action_value v JOIN players p USING (player_id)
      WHERE v.match_id = (SELECT match_id FROM matches WHERE ${LEICESTER_ARSENAL}
                          ORDER BY match_date LIMIT 1)
      GROUP BY p.player_id, p.name, p.nickname ORDER BY sum(v.vaep) DESC LIMIT 6`),
  },
  R18: {
    names: player(
      `${RANKED} JOIN player_season_metric m ON m.player_id = q.player_id AND m.metric_id = 'key_passes'
       WHERE q.team_id = ${teamId('Tottenham Hotspur')} ORDER BY m.total DESC LIMIT 2`,
    ),
  },
  R19: {
    names: {
      kind: 'formation',
      min: 1,
      sql: `SELECT formation AS value FROM team_match_formation WHERE team_id = ${teamId('Leicester City')}
        GROUP BY formation ORDER BY count(*) DESC LIMIT 1`,
    },
  },
  R20: {
    words: ['defensive action'],
    names: team(
      `SELECT t.name AS value FROM team_season s JOIN teams t USING (team_id, comp_season)
       WHERE s.league_rank_ppda <= 3`,
    ),
  },
  R21: { words: ['drop', 'midfield', 'deep'], names: player(anyOf(`q.grp IN ('ST', 'AM_W')`)) },

  F1: { names: player(playerNamed('Vardy')) },
  'F1.1': { words: ['goal', ...CHANCES] },
  'F1.2': { names: player(anyOf(`q.grp = 'ST' AND p.name NOT ILIKE '%Vardy%'`)) },
  'F1.3': { age: true },
  F2: { names: player(top('xa', MIDFIELD, 10), 2) },
  'F2.1': { names: player(anyOf(`q.grp IN (${MIDFIELD})`)), age: true },
  'F2.2': { names: player(anyOf(`q.grp IN (${MIDFIELD})`), 2) },

  C1: { names: player(playerById(10960)) },
  C2: { names: player(playerById(10960)), words: ['match', 'form', 'game'] },
  C3: { names: team(teamNamed('Leicester City')), words: REASONS },
  C4: { names: player(playerById(10960)), words: CHANCES },

  P1: { names: player(playerNamed('John Stones')), words: OUT_OF_100 },
  P2: { names: player(playerNamed('Kant')), words: OUT_OF_100 },
  P3: { names: player(playerNamed('bregas')), words: OUT_OF_100 },
  P4: { names: player(playerNamed('Gareth Barry')), words: ['between'] },
  P5: { names: player(`${playerNamed('Kant')} OR name ILIKE '%bregas%'`, 2) },
  P6: {
    names: player(
      `SELECT p.name, p.nickname FROM player_rating r JOIN players p USING (player_id)
       WHERE r.rating_group = 'MID6' AND r.is_primary ORDER BY r.rank LIMIT 4`,
      2,
    ),
  },
};
