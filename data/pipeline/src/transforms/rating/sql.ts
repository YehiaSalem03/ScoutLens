/**
 * SQL of the position ratings. apply.ts runs it in this order: the style measures, the members of each
 * rating group, their values, percentiles, scores and ranks.
 *
 * Design position: the minutes bar, the position group and the percentile formula are the ones of the
 * season percentiles (transforms/player/sql.ts), so a stat that counts the same way for both reads the
 * same in both. A player ranked in a second group (is_primary FALSE) is placed in that pool without being
 * counted for anyone else in it.
 */

/** Event types that count as defending in a midfielder's style. */
const DEFEND_TYPES = [
  'Duel',
  'Interception',
  'Ball Recovery',
  'Block',
  'Clearance',
  'Pressure',
  'Foul Committed',
  'Dribbled Past',
];

/** Season totals the style measures read, from the per-match counts. */
const STYLE_COUNTS = [
  'key_passes',
  'passes_into_box',
  'box_touches',
  'passes_into_final_third',
  'passes_completed',
];

const list = (items: readonly string[]): string => items.map((i) => `'${i}'`).join(', ');

/**
 * One midfield_style row per DM_CM player with the minutes (`_season`), from all their located actions
 * except receiving the ball. A share with nothing to divide by is NULL.
 */
export const INSERT_STYLE_SQL = `INSERT INTO midfield_style
WITH actions AS (
  SELECT m.comp_season, e.player_id,
    count(*) AS n,
    avg(e.x) AS height,
    count(*) FILTER (WHERE e.type IN (${list(DEFEND_TYPES)})) AS defending,
    count(*) FILTER (WHERE e.type = 'Shot') AS shots
  FROM events e JOIN matches m ON m.match_id = e.match_id
  WHERE e.player_id IS NOT NULL AND e.x IS NOT NULL AND e.type <> 'Ball Receipt*'
  GROUP BY m.comp_season, e.player_id
), counts AS (
  SELECT comp_season, player_id,
    ${STYLE_COUNTS.map((id) => `COALESCE(sum(total) FILTER (WHERE metric_id = '${id}'), 0) AS ${id}`).join(',\n    ')}
  FROM player_match_metric WHERE metric_id IN (${list(STYLE_COUNTS)})
  GROUP BY comp_season, player_id
)
SELECT s.comp_season, s.player_id, a.height, a.defending / a.n,
  (COALESCE(c.key_passes, 0) + COALESCE(c.passes_into_box, 0) + a.shots + COALESCE(c.box_touches, 0)) / a.n,
  c.passes_into_final_third / NULLIF(c.passes_completed, 0)
FROM _season s
JOIN actions a ON a.comp_season = s.comp_season AND a.player_id = s.player_id
LEFT JOIN counts c ON c.comp_season = s.comp_season AND c.player_id = s.player_id
WHERE s.eligible AND s.position_group = 'DM_CM'`;

export const SELECT_STYLE_SQL = `SELECT comp_season, player_id::INTEGER AS player_id, height, defend_share,
  create_share, final_third_share
FROM midfield_style
WHERE height IS NOT NULL AND final_third_share IS NOT NULL
ORDER BY comp_season, player_id`;

export const CREATE_MEMBER_SQL = `CREATE TEMP TABLE _rating_member (
  comp_season TEXT, player_id INT, rating_group TEXT, is_primary BOOLEAN, between_roles BOOLEAN)`;

/** Every centre-back with the minutes is in the CB pool. */
export const INSERT_CB_MEMBERS_SQL = `INSERT INTO _rating_member
SELECT comp_season, player_id, 'CB', TRUE, FALSE FROM _season WHERE eligible AND position_group = 'CB'`;

export interface MemberRow {
  compSeason: string;
  playerId: number;
  group: string;
  isPrimary: boolean;
  betweenRoles: boolean;
}

export interface WeightRow {
  group: string;
  part: string;
  share: number;
  metricId: string;
  weight: number;
  lowerBetter: boolean;
  /** The denominator of a rate, NULL for a per-90. */
  denominator: string | null;
  minAttempts: number;
}

const text = (v: string | null): string => (v === null ? 'NULL' : `'${v.replaceAll("'", "''")}'`);

export function insertMembersSql(members: readonly MemberRow[]): string {
  return `INSERT INTO _rating_member VALUES ${members
    .map(
      (m) =>
        `(${text(m.compSeason)}, ${m.playerId}, ${text(m.group)}, ${m.isPrimary}, ${m.betweenRoles})`,
    )
    .join(', ')}`;
}

export function createWeightSql(weights: readonly WeightRow[]): string[] {
  return [
    `CREATE TEMP TABLE _rating_weight (rating_group TEXT, part_id TEXT, share DOUBLE, metric_id TEXT,
      weight DOUBLE, lower_better BOOLEAN, den TEXT, min_attempts INTEGER)`,
    `INSERT INTO _rating_weight VALUES ${weights
      .map(
        (w) =>
          `(${text(w.group)}, ${text(w.part)}, ${w.share}, ${text(w.metricId)}, ${w.weight}, ${w.lowerBetter}, ${text(w.denominator)}, ${w.minAttempts})`,
      )
      .join(', ')}`,
  ];
}

/**
 * The value a percentile ranks, as for the season percentiles: the per-90, or the rate when there are
 * enough attempts. NULL under the minutes bar.
 */
export const CREATE_VALUE_SQL = `CREATE TEMP TABLE _rating_value AS
WITH metric AS (
  SELECT DISTINCT metric_id, den, min_attempts FROM _rating_weight
), attempts AS (
  SELECT comp_season, player_id, metric_id, sum(total) AS n FROM player_match_metric
  WHERE metric_id IN (SELECT den FROM metric) GROUP BY comp_season, player_id, metric_id
)
SELECT v.comp_season, v.player_id, v.metric_id,
  CASE WHEN c.den IS NULL THEN v.per90 WHEN COALESCE(a.n, 0) >= c.min_attempts THEN v.total END AS v
FROM _season s
JOIN player_season_metric v ON v.comp_season = s.comp_season AND v.player_id = s.player_id
JOIN metric c ON c.metric_id = v.metric_id
LEFT JOIN attempts a ON a.comp_season = v.comp_season AND a.player_id = v.player_id AND a.metric_id = c.den
WHERE s.eligible`;

/**
 * Percentile = (below + 0.5 x ties) / n x 100 in the group's own pool, ties including the player, high
 * always good. A player outside the pool is counted in their own figure only. NULL when the value is
 * missing or the pool has under minPoolSize values.
 */
export function createPercentileSql(minPoolSize: number): string {
  return `CREATE TEMP TABLE _rating_pct AS
WITH val AS (
  SELECT m.comp_season, m.player_id, m.rating_group, m.is_primary, w.part_id, w.share, w.metric_id, w.weight,
    CASE WHEN w.lower_better THEN -v.v ELSE v.v END AS s
  FROM _rating_member m
  JOIN _rating_weight w ON w.rating_group = m.rating_group
  LEFT JOIN _rating_value v ON v.comp_season = m.comp_season AND v.player_id = m.player_id
    AND v.metric_id = w.metric_id
)
SELECT a.comp_season, a.player_id, a.rating_group, a.part_id, a.share, a.metric_id, a.weight,
  CASE WHEN a.s IS NOT NULL AND count(p.s) >= ${minPoolSize} THEN
    (count(p.s) FILTER (WHERE p.s < a.s)
      + 0.5 * (count(p.s) FILTER (WHERE p.s = a.s) + CASE WHEN a.is_primary THEN 0 ELSE 1 END))
    / (count(p.s) + CASE WHEN a.is_primary THEN 0 ELSE 1 END) * 100.0 END AS percentile
FROM val a
LEFT JOIN val p ON p.comp_season = a.comp_season AND p.rating_group = a.rating_group
  AND p.metric_id = a.metric_id AND p.is_primary
GROUP BY a.comp_season, a.player_id, a.rating_group, a.is_primary, a.part_id, a.share, a.metric_id, a.weight, a.s`;
}

/**
 * A part is the weighted average of the percentiles there are, and the score adds the parts by share. No
 * score when a whole part is missing. Rounded so that two equal ratings stay equal whatever order the
 * sums ran in.
 */
export const CREATE_SCORE_SQL = `CREATE TEMP TABLE _rating_score AS
WITH part AS (
  SELECT comp_season, player_id, rating_group, part_id, share,
    sum(weight * percentile) / NULLIF(sum(weight) FILTER (WHERE percentile IS NOT NULL), 0) AS score
  FROM _rating_pct
  GROUP BY comp_season, player_id, rating_group, part_id, share
), total AS (
  SELECT comp_season, player_id, rating_group,
    CASE WHEN count(score) = count(*) THEN round(sum(share * score), 9) END AS score,
    round(max(score) FILTER (WHERE part_id = 'defending'), 9) AS defending,
    round(max(score) FILTER (WHERE part_id = 'on_ball'), 9) AS on_ball
  FROM part
  GROUP BY comp_season, player_id, rating_group
)
SELECT t.*, m.is_primary, m.between_roles, s.minutes
FROM total t
JOIN _rating_member m ON m.comp_season = t.comp_season AND m.player_id = t.player_id
  AND m.rating_group = t.rating_group
JOIN _season s ON s.comp_season = t.comp_season AND s.player_id = t.player_id
WHERE t.score IS NOT NULL`;

/** Ranks against the pool: by score, then minutes, then the lower player id. */
export const INSERT_RATING_SQL = `INSERT INTO player_rating
SELECT a.comp_season, a.player_id, a.rating_group, a.is_primary, a.between_roles, a.score, a.defending, a.on_ball,
  (1 + count(p.player_id) FILTER (WHERE p.score > a.score
    OR (p.score = a.score AND (p.minutes > a.minutes OR (p.minutes = a.minutes AND p.player_id < a.player_id)))))::INTEGER,
  (count(p.player_id) + CASE WHEN a.is_primary THEN 0 ELSE 1 END)::INTEGER
FROM _rating_score a
LEFT JOIN _rating_score p ON p.comp_season = a.comp_season AND p.rating_group = a.rating_group AND p.is_primary
GROUP BY a.comp_season, a.player_id, a.rating_group, a.is_primary, a.between_roles, a.score, a.defending,
  a.on_ball, a.minutes`;

export const INSERT_RATING_METRIC_SQL = `INSERT INTO player_rating_metric
SELECT p.comp_season, p.player_id, p.rating_group, p.metric_id, p.weight, p.percentile
FROM _rating_pct p
JOIN player_rating r ON r.comp_season = p.comp_season AND r.player_id = p.player_id
  AND r.rating_group = p.rating_group`;
