/**
 * SQL for match_state_timeline and player_season_state_metric (Q5).
 *
 * Design position: time is ELAPSED play time in seconds, the same clock the lineup minutes use.
 * The event clock (minute * 60 + second) restarts at 45:00 for period 2, so a period's elapsed
 * offset is the summed real length of the periods before it, and a period's real end is the
 * latest clock reading in it (the Half End event). A player's on-pitch interval is
 * [start, start + minutes]: a starter starts at 0, a substitute when his Substitution event
 * fired. Using his minutes for the length means a sending-off or injury that ended his match
 * early is covered without a card field, and state minutes add up to match minutes by
 * construction. An action belongs to the interval it falls in, closed on the right, so the shot
 * that scores counts under the score BEFORE the goal. Penalty shoot-outs (period 5) are ignored.
 */

const SECONDS = `(e.minute * 60 + e.second)`;
const ELAPSED = `po.off_s + (${SECONDS} - po.start_c)`;

export const GAME_STATES = ['winning', 'drawing', 'losing'] as const;

const STATE_OF = `CASE WHEN tl.diff > 0 THEN 'winning' WHEN tl.diff = 0 THEN 'drawing' ELSE 'losing' END`;

/** Statements that build the timeline, in order. */
export const TIMELINE_SQL: readonly string[] = [
  // One row per (match, period): clock at its start, elapsed seconds before it, total elapsed.
  `CREATE TEMP TABLE _period_off AS
WITH p AS (
  SELECT match_id, period, max(minute * 60 + second) AS end_c,
    CASE period WHEN 1 THEN 0 WHEN 2 THEN 2700 WHEN 3 THEN 5400 ELSE 6300 END AS start_c
  FROM events WHERE period BETWEEN 1 AND 4 GROUP BY match_id, period
), d AS (SELECT *, GREATEST(end_c - start_c, 0) AS dur FROM p)
SELECT match_id, period, start_c::DOUBLE AS start_c,
  COALESCE(sum(dur) OVER (PARTITION BY match_id ORDER BY period ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)::DOUBLE AS off_s,
  (sum(dur) OVER (PARTITION BY match_id))::DOUBLE AS match_end_s
FROM d`,
  `CREATE TEMP TABLE _match_end AS SELECT DISTINCT match_id, match_end_s FROM _period_off`,
  // Every goal in a playing period: goals from the shots table plus own goals (credited to the beneficiary).
  `CREATE TEMP TABLE _goal AS
SELECT row_number() OVER (ORDER BY match_id, el_s, team_id) AS gid, match_id, team_id, el_s
FROM (
  SELECT e.match_id, s.team_id, ${ELAPSED} AS el_s
  FROM shots s JOIN events e ON e.event_id = s.event_id
  JOIN _period_off po ON po.match_id = e.match_id AND po.period = e.period
  WHERE s.is_goal
  UNION ALL
  SELECT e.match_id, e.team_id, ${ELAPSED}
  FROM events e JOIN _period_off po ON po.match_id = e.match_id AND po.period = e.period
  WHERE e.type = 'Own Goal For'
)`,
  `INSERT INTO match_state_timeline (match_id, team_id, start_s, end_s, diff)
WITH sides AS (
  SELECT match_id, home_team_id AS team_id FROM matches
  UNION ALL SELECT match_id, away_team_id FROM matches
), steps AS (
  SELECT s.match_id, s.team_id, g.el_s AS start_s, g.gid,
    sum(CASE WHEN g.team_id = s.team_id THEN 1 ELSE -1 END)
      OVER (PARTITION BY s.match_id, s.team_id ORDER BY g.el_s, g.gid) AS diff
  FROM sides s JOIN _goal g ON g.match_id = s.match_id
), pts AS (
  SELECT match_id, team_id, 0.0 AS start_s, -1 AS gid, 0 AS diff FROM sides
  UNION ALL SELECT match_id, team_id, start_s, gid, diff FROM steps
), iv AS (
  SELECT p.match_id, p.team_id, p.start_s, p.diff,
    COALESCE(lead(p.start_s) OVER (PARTITION BY p.match_id, p.team_id ORDER BY p.start_s, p.gid), me.match_end_s) AS end_s
  FROM pts p JOIN _match_end me ON me.match_id = p.match_id
)
SELECT match_id, team_id, start_s, end_s, diff::INTEGER FROM iv WHERE end_s > start_s`,
  // On-pitch intervals per player-match.
  `CREATE TEMP TABLE _on AS
WITH sub_on AS (
  SELECT s.match_id, s.player_on AS player_id, min(${ELAPSED}) AS a_s
  FROM substitutions s
  JOIN events e ON e.match_id = s.match_id AND e.type = 'Substitution' AND e.player_id = s.player_off AND e.t_ms = s.t_ms
  JOIN _period_off po ON po.match_id = e.match_id AND po.period = e.period
  GROUP BY s.match_id, s.player_on
), base AS (
  SELECT pm.match_id, pm.player_id, pm.team_id, pm.minutes * 60.0 AS len, me.match_end_s,
    CASE WHEN pm.started THEN 0.0
         ELSE COALESCE(so.a_s, GREATEST(0.0, me.match_end_s - pm.minutes * 60.0)) END AS a_s
  FROM player_match pm
  JOIN _match_end me ON me.match_id = pm.match_id
  LEFT JOIN sub_on so ON so.match_id = pm.match_id AND so.player_id = pm.player_id
  WHERE pm.minutes > 0
)
SELECT match_id, player_id, team_id, a_s, LEAST(a_s + len, match_end_s) AS b_s FROM base`,
  // Seconds each player spent in each state, per match.
  `CREATE TEMP TABLE _pstate AS
SELECT o.match_id, o.player_id, ${STATE_OF} AS state,
  sum(GREATEST(0.0, LEAST(o.b_s, tl.end_s) - GREATEST(o.a_s, tl.start_s))) AS seconds
FROM _on o
JOIN match_state_timeline tl ON tl.match_id = o.match_id AND tl.team_id = o.team_id
  AND tl.start_s < o.b_s AND tl.end_s > o.a_s
GROUP BY o.match_id, o.player_id, ${STATE_OF}`,
  // Each action tagged with the player's state when it happened.
  `CREATE TEMP TABLE _ev_s AS
SELECT x.*, ${STATE_OF} AS state
FROM (
  SELECT ev.*, pm.team_id, ${ELAPSED} AS el_s
  FROM _ev ev
  JOIN events e ON e.event_id = ev.event_id
  JOIN player_match pm ON pm.match_id = ev.match_id AND pm.player_id = ev.player_id
  JOIN _period_off po ON po.match_id = ev.match_id AND po.period = e.period
) x
JOIN match_state_timeline tl ON tl.match_id = x.match_id AND tl.team_id = x.team_id
  AND (x.el_s > tl.start_s OR tl.start_s = 0) AND x.el_s <= tl.end_s`,
  `CREATE TEMP TABLE _shots_s AS
SELECT x.*, ${STATE_OF} AS state
FROM (
  SELECT s.*, pm.team_id, ${ELAPSED} AS el_s
  FROM _shots s
  JOIN events e ON e.event_id = s.event_id
  JOIN player_match pm ON pm.match_id = s.match_id AND pm.player_id = s.player_id
  JOIN _period_off po ON po.match_id = s.match_id AND po.period = e.period
) x
JOIN match_state_timeline tl ON tl.match_id = x.match_id AND tl.team_id = x.team_id
  AND (x.el_s > tl.start_s OR tl.start_s = 0) AND x.el_s <= tl.end_s`,
];

/** Fills player_season_state_metric from `_pstate` and `_state_totals` (both temp tables). */
export function insertStateMetricSql(metricIds: readonly string[]): string {
  const metrics = metricIds.map((id) => `('${id}')`).join(', ');
  const states = GAME_STATES.map((s) => `('${s}')`).join(', ');
  return `INSERT INTO player_season_state_metric
  (comp_season, player_id, state, metric_id, minutes, total, per90)
WITH mins AS (
  SELECT m.comp_season, ps.player_id, ps.state, sum(ps.seconds) / 60.0 AS minutes
  FROM _pstate ps JOIN matches m ON m.match_id = ps.match_id
  GROUP BY m.comp_season, ps.player_id, ps.state
), tot AS (
  SELECT comp_season, player_id, state, metric_id, sum(total) AS total
  FROM _state_totals GROUP BY comp_season, player_id, state, metric_id
)
SELECT p.comp_season, p.player_id, st.state, g.metric_id,
  COALESCE(mi.minutes, 0.0), COALESCE(t.total, 0.0),
  CASE WHEN COALESCE(mi.minutes, 0.0) > 0 THEN COALESCE(t.total, 0.0) * 90.0 / mi.minutes END
FROM (SELECT DISTINCT comp_season, player_id FROM _season) p
CROSS JOIN (VALUES ${states}) st(state)
CROSS JOIN (VALUES ${metrics}) g(metric_id)
LEFT JOIN mins mi ON mi.comp_season = p.comp_season AND mi.player_id = p.player_id AND mi.state = st.state
LEFT JOIN tot t ON t.comp_season = p.comp_season AND t.player_id = p.player_id
  AND t.state = st.state AND t.metric_id = g.metric_id`;
}

export const GAME_STATE_TEMP_TABLES = [
  '_period_off',
  '_match_end',
  '_goal',
  '_on',
  '_pstate',
  '_ev_s',
  '_shots_s',
  '_state_totals',
] as const;
