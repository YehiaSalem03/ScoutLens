/**
 * SQL for player_match_metric and metric_reliability (Q5).
 *
 * Design position: reliability is measured on the data itself. Each player's matches in a
 * competition-season are split into odd and even halves by date, a per-90 (or rate) value is
 * computed per half, and the Pearson r across players says how much of the between-player
 * spread is stable rather than match-to-match noise. Spearman-Brown then turns that r into the
 * minutes after which a single per-90 reaches the target reliability. The metric definitions
 * are the ones that fill the season table (MATCH_COUNT_SQL reuses them), so the two cannot
 * disagree. Position groups where a metric is not ranked are left out of its pool: a goalkeeper's
 * zero goals would otherwise inflate or deflate r.
 */
import type { PlayerMetricConfig } from './config.ts';

const list = (items: readonly string[]): string => items.map((i) => `'${i}'`).join(', ');

/** Per-match counts of every published and support metric, with the player's minutes in that match. */
export const INSERT_MATCH_METRIC_SQL = `INSERT INTO player_match_metric
  (comp_season, match_id, player_id, metric_id, minutes, total)
SELECT t.comp_season, t.match_id, t.player_id, t.metric_id, pm.minutes, t.total
FROM _match_totals t
JOIN player_match pm ON pm.match_id = t.match_id AND pm.player_id = t.player_id`;

/**
 * The temp tables the split needs, in order, then the insert. `unavailable` lists metric ids
 * (xG or xT based) that were not computed in this build; they get a row with NULL r.
 */
export function reliabilitySql(cfg: PlayerMetricConfig, unavailable: readonly string[]): string[] {
  const { minHalfMinutes, targetR, minPlayers } = cfg.reliability;
  const skip = unavailable.length > 0 ? list(unavailable) : `''`;
  const value = (half: 0 | 1): string => `CASE WHEN c.kind = 'rate'
      THEN CASE WHEN COALESCE(td.t${half}, 0) > 0 THEN 100.0 * COALESCE(tn.t${half}, 0) / td.t${half} END
      ELSE COALESCE(t.t${half}, 0) * 90.0 / hm.m${half} END`;
  return [
    // Matches the player played, numbered by date; odd and even numbers are the two halves.
    `CREATE TEMP TABLE _half AS
SELECT m.comp_season, pm.player_id, pm.match_id, pm.minutes,
  (row_number() OVER (PARTITION BY m.comp_season, pm.player_id ORDER BY m.match_date, m.match_id) % 2)::INTEGER AS half
FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
WHERE pm.minutes > 0`,
    `CREATE TEMP TABLE _hm AS
SELECT comp_season, player_id,
  sum(minutes) FILTER (WHERE half = 0) AS m0, sum(minutes) FILTER (WHERE half = 1) AS m1
FROM _half GROUP BY comp_season, player_id`,
    `CREATE TEMP TABLE _htot AS
SELECT h.comp_season, h.player_id, t.metric_id,
  sum(t.total) FILTER (WHERE h.half = 0) AS t0, sum(t.total) FILTER (WHERE h.half = 1) AS t1
FROM player_match_metric t JOIN _half h ON h.match_id = t.match_id AND h.player_id = t.player_id
GROUP BY h.comp_season, h.player_id, t.metric_id`,
    `CREATE TEMP TABLE _pair AS
SELECT s.comp_season, c.metric_id, s.player_id, hm.m0, hm.m1,
  ${value(0)} AS v0,
  ${value(1)} AS v1
FROM _season s
JOIN _hm hm ON hm.comp_season = s.comp_season AND hm.player_id = s.player_id
CROSS JOIN _catalog c
LEFT JOIN _htot t ON t.comp_season = s.comp_season AND t.player_id = s.player_id AND t.metric_id = c.metric_id
LEFT JOIN _htot tn ON tn.comp_season = s.comp_season AND tn.player_id = s.player_id AND tn.metric_id = c.num
LEFT JOIN _htot td ON td.comp_season = s.comp_season AND td.player_id = s.player_id AND td.metric_id = c.den
WHERE hm.m0 >= ${minHalfMinutes} AND hm.m1 >= ${minHalfMinutes}
  AND COALESCE(list_contains(c.grp, s.position_group), FALSE)
  AND c.metric_id NOT IN (${skip})`,
    // Spearman-Brown: a measure k times as long as a half has r_k = k r / (1 + (k - 1) r), so
    // r_k = target needs k = target (1 - r) / (r (1 - target)) half-lengths.
    `INSERT INTO metric_reliability (comp_season, metric_id, r_half, n_players, minutes_to_reliable)
WITH agg AS (
  SELECT comp_season, metric_id,
    count(*) FILTER (WHERE v0 IS NOT NULL AND v1 IS NOT NULL) AS n,
    corr(v0, v1) AS r_raw,
    avg((m0 + m1) / 2.0) FILTER (WHERE v0 IS NOT NULL AND v1 IS NOT NULL) AS half_len
  FROM _pair GROUP BY comp_season, metric_id
), r AS (
  SELECT cs.comp_season, c.metric_id, COALESCE(a.n, 0)::INTEGER AS n, a.half_len,
    CASE WHEN COALESCE(a.n, 0) >= ${minPlayers} AND isfinite(a.r_raw) THEN a.r_raw END AS r
  FROM (SELECT DISTINCT comp_season FROM _season) cs
  CROSS JOIN _catalog c
  LEFT JOIN agg a ON a.comp_season = cs.comp_season AND a.metric_id = c.metric_id
)
SELECT comp_season, metric_id, r, n,
  CASE WHEN r IS NULL OR r <= 0 THEN NULL
       WHEN r >= 1 THEN 0.0
       ELSE ${targetR} * (1 - r) / (r * (1 - ${targetR})) * half_len END
FROM r`,
  ];
}

export const RELIABILITY_TEMP_TABLES = ['_match_totals', '_half', '_hm', '_htot', '_pair'] as const;
