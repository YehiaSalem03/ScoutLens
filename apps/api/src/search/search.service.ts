/**
 * Player search over `player_season`.
 *
 * Design position: the unit of a result is a player-season (one player in one competition-season),
 * because percentiles exist per competition-season and a mid-season transfer must not show twice.
 * Every value that comes from a client is bound as a parameter; the only interpolated SQL is
 * chosen from closed whitelists (sort column, direction) or is a validated integer (paging).
 * Scored search (`weights`, `min`): the criteria become a small VALUES table of whitelisted metric
 * ids with bound weights and floors, joined to each player-season's stored percentiles. Those
 * percentiles are already direction-adjusted by the pipeline (high = good, also for fewer-is-better
 * metrics), so the score is a plain weighted mean.
 */
import { Inject, Injectable } from '@nestjs/common';
import { keyMetricIds, metricById, type PositionGroupId } from '@scoutlens/shared';
import { DuckDbService, type Db, type SqlValue } from '../data/duckdb.service';
import { parseCriteria, type Criteria } from './search.criteria';
import type { PlayerSearchPage, PlayerSearchQuery } from './search.schemas';

interface BaseRow {
  player_id: number;
  name: string;
  nickname: string | null;
  comp_season: string;
  team_id: number | null;
  team_name: string | null;
  position_group: PositionGroupId | null;
  role_label: string | null;
  minutes: number;
  matches: number;
  age: number | null;
  score: number | null;
  total: number;
}

interface MetricRow {
  player_id: number;
  comp_season: string;
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
}

/** player_season collapsed to one row per player and competition-season. */
const PLAYER_SEASON_CTE = `
  ps AS (
    SELECT comp_season, player_id,
           sum(minutes) AS minutes, sum(matches)::INTEGER AS matches,
           arg_max(position_group, minutes) AS position_group,
           arg_max(team_id, minutes) AS team_id,
           arg_max(role_label, minutes) AS role_label,
           max(age_at_start) AS age
    FROM player_season GROUP BY comp_season, player_id
  )`;

/**
 * Per player-season: how many criteria metrics have a percentile, the weighted mean of the
 * weighted ones, and whether every floor is met. `crit` is the bound VALUES table.
 */
function criteriaCte(c: Criteria): { sql: string; params: SqlValue[] } {
  const ids = [
    ...new Set([...c.weights.map((w) => w.metric_id), ...c.mins.map((m) => m.metric_id)]),
  ];
  const weightOf = new Map(c.weights.map((w) => [w.metric_id, w.weight]));
  const minOf = new Map(c.mins.map((m) => [m.metric_id, m.min]));
  const params: SqlValue[] = ids.flatMap((id) => [
    id,
    weightOf.get(id) ?? null,
    minOf.get(id) ?? null,
  ]);
  const values = ids.map(() => '(?, ?::DOUBLE, ?::DOUBLE)').join(', ');
  const sql = `
  crit(metric_id, weight, min_pct) AS (VALUES ${values}),
  cs AS (
    SELECT ps.comp_season, ps.player_id,
           count(*)::INTEGER AS n_crit, count(sm.percentile)::INTEGER AS n_have,
           sum(sm.percentile * c.weight) / nullif(sum(c.weight), 0) AS score,
           coalesce(bool_and(c.min_pct IS NULL OR sm.percentile >= c.min_pct), TRUE) AS passes
    FROM ps CROSS JOIN crit c
    LEFT JOIN player_season_metric sm
      ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = c.metric_id
    GROUP BY ps.comp_season, ps.player_id
  )`;
  return { sql, params };
}

const FROM_CLAUSE = `
  FROM ps
  JOIN players p ON p.player_id = ps.player_id
  LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ps.comp_season`;

@Injectable()
export class SearchService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  searchPlayers(query: PlayerSearchQuery): Promise<PlayerSearchPage> {
    return this.duck.withConnection((db) => this.run(db, query));
  }

  private async run(db: Db, query: PlayerSearchQuery): Promise<PlayerSearchPage> {
    const { criteria } = parseCriteria(query);
    const scored = criteria.weights.length + criteria.mins.length > 0;
    const sortKey = query.sort ?? (criteria.weights.length > 0 ? 'score' : 'minutes');
    const cte = scored ? criteriaCte(criteria) : null;
    const withSql = `WITH ${PLAYER_SEASON_CTE}${cte ? `,${cte.sql}` : ''}`;
    const withParams = cte?.params ?? [];
    const critJoin = scored
      ? 'JOIN cs ON cs.comp_season = ps.comp_season AND cs.player_id = ps.player_id'
      : '';
    const scoreSql = scored ? 'cs.score' : 'NULL::DOUBLE';

    const base = baseFilters(query);
    const matchesOthers = [...base.where, ...ageFilters(query)];
    const otherParams = [...base.params, ...ageParams(query)];
    // A criteria metric with no percentile (too few minutes or attempts) cannot be scored: those
    // players are left out and counted. A missed floor just drops the player.
    const filtered = scored
      ? [...matchesOthers, 'cs.n_have = cs.n_crit', 'cs.passes']
      : matchesOthers;
    const params = otherParams;

    let excludedLowMinutes = 0;
    if (scored) {
      const [c] = await db.all<{ n: number }>(
        `${withSql} SELECT count(*)::INTEGER AS n ${FROM_CLAUSE} ${critJoin} ${whereSql([...matchesOthers, 'cs.n_have < cs.n_crit'])}`,
        [...withParams, ...otherParams],
      );
      excludedLowMinutes = c?.n ?? 0;
    }

    const sortMetric = metricById(sortKey) ? sortKey : null;
    const dir = query.dir === 'asc' ? 'ASC' : 'DESC';
    // A metric sort orders by the raw value across positions, as a season total or per 90. A
    // player under the per-90 minutes bar has a NULL per-90, which sorts last. A rate metric has
    // no per-90 (its percentage is its total) and a handful of attempts makes a meaningless 100%,
    // so only players who qualified for a percentile are ranked.
    const sortKind = sortMetric ? metricById(sortMetric)?.kind : undefined;
    const sortBase = {
      name: 'lower(strip_accents(p.name))',
      minutes: 'ps.minutes',
      matches: 'ps.matches',
      age: 'ps.age',
      score: 'cs.score',
    };
    const sortExpr = sortMetric
      ? sortKind === 'rate'
        ? 'CASE WHEN sm.percentile IS NULL THEN NULL ELSE sm.total END'
        : query.basis === 'per90'
          ? 'sm.per90'
          : 'sm.total'
      : sortBase[sortKey as keyof typeof sortBase];
    const sortJoin = sortMetric
      ? 'LEFT JOIN player_season_metric sm ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = ?'
      : '';
    const sortParams: SqlValue[] = sortMetric ? [sortMetric] : [];

    const offset = (query.page - 1) * query.pageSize;
    const rows = await db.all<BaseRow>(
      `${withSql}
       SELECT ps.player_id, p.name, p.nickname, ps.comp_season, ps.team_id, t.name AS team_name,
              ps.position_group, ps.role_label, ps.minutes, ps.matches, ps.age,
              ${scoreSql} AS score, (count(*) OVER ())::INTEGER AS total
       ${FROM_CLAUSE}
       ${critJoin}
       ${sortJoin}
       ${whereSql(filtered)}
       ORDER BY ${sortExpr} ${dir} NULLS LAST, lower(strip_accents(p.name)) ASC, ps.player_id ASC
       LIMIT ${query.pageSize} OFFSET ${offset}`,
      [...withParams, ...sortParams, ...params],
    );

    let total = rows[0]?.total ?? 0;
    // An out-of-range page returns no rows, so the window count is lost: ask again.
    if (rows.length === 0 && query.page > 1) {
      const [c] = await db.all<{ n: number }>(
        `${withSql} SELECT count(*)::INTEGER AS n ${FROM_CLAUSE} ${critJoin} ${whereSql(filtered)}`,
        [...withParams, ...params],
      );
      total = c?.n ?? 0;
    }

    let ageUnknownExcluded: number | null = null;
    if (query.ageMin !== undefined || query.ageMax !== undefined) {
      const [c] = await db.all<{ n: number }>(
        `WITH ${PLAYER_SEASON_CTE} SELECT count(*)::INTEGER AS n ${FROM_CLAUSE} ${whereSql([...base.where, 'ps.age IS NULL'])}`,
        base.params,
      );
      ageUnknownExcluded = c?.n ?? 0;
    }

    const metrics = await this.loadMetrics(db, rows);
    return {
      items: rows.map((r) => toRow(r, metrics, sortMetric, criteria)),
      page: query.page,
      page_size: query.pageSize,
      total,
      sort: sortKey,
      dir: query.dir,
      excluded_low_minutes: excludedLowMinutes,
      age_unknown_excluded: ageUnknownExcluded,
    };
  }

  private async loadMetrics(db: Db, rows: BaseRow[]): Promise<Map<string, MetricRow>> {
    if (rows.length === 0) return new Map();
    const ids = [...new Set(rows.map((r) => r.player_id))];
    const found = await db.all<MetricRow>(
      `SELECT player_id, comp_season, metric_id, total, per90, percentile
       FROM player_season_metric WHERE player_id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    return new Map(found.map((m) => [`${m.comp_season}|${m.player_id}|${m.metric_id}`, m]));
  }
}

function baseFilters(q: PlayerSearchQuery): { where: string[]; params: SqlValue[] } {
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (q.q) {
    where.push(
      `(lower(strip_accents(p.name)) LIKE ? ESCAPE '\\' OR lower(strip_accents(coalesce(p.nickname, ''))) LIKE ? ESCAPE '\\')`,
    );
    const like = `%${escapeLike(q.q.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())}%`;
    params.push(like, like);
  }
  if (q.comp) {
    where.push('ps.comp_season = ?');
    params.push(q.comp);
  }
  if (q.pos) {
    where.push('ps.position_group = ?');
    params.push(q.pos);
  }
  // A player between roles has a rating row in both groups.
  if (q.midfield) {
    where.push(
      'EXISTS (SELECT 1 FROM player_rating r WHERE r.comp_season = ps.comp_season AND r.player_id = ps.player_id AND r.rating_group = ?)',
    );
    params.push(q.midfield === 'six' ? 'MID6' : 'MID8');
  }
  if (q.role) {
    where.push('ps.role_label = ?');
    params.push(q.role);
  }
  if (q.minMinutes > 0) {
    where.push('ps.minutes >= ?');
    params.push(q.minMinutes);
  }
  return { where, params };
}

function ageFilters(q: PlayerSearchQuery): string[] {
  const out: string[] = [];
  if (q.ageMin !== undefined) out.push('ps.age >= ?');
  if (q.ageMax !== undefined) out.push('ps.age <= ?');
  return out;
}

function ageParams(q: PlayerSearchQuery): SqlValue[] {
  return [q.ageMin, q.ageMax].filter((v): v is number => v !== undefined);
}

function whereSql(clauses: string[]): string {
  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}

/** `%` and `_` in user text must match literally. */
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

type KeyMetricRow = PlayerSearchPage['items'][number]['key_metrics'][number];

function toKeyMetric(r: BaseRow, metrics: Map<string, MetricRow>, id: string): KeyMetricRow[] {
  const def = metricById(id);
  const m = metrics.get(`${r.comp_season}|${r.player_id}|${id}`);
  if (!def || !m) return [];
  return [
    {
      metric_id: id,
      label: def.label,
      unit: def.unit,
      kind: def.kind,
      polarity: def.polarity,
      total: m.total,
      per90: m.per90,
      percentile: m.percentile,
    },
  ];
}

function matchedMetrics(
  r: BaseRow,
  metrics: Map<string, MetricRow>,
  c: Criteria,
): PlayerSearchPage['items'][number]['matched'] {
  const ids = [
    ...new Set([...c.weights.map((w) => w.metric_id), ...c.mins.map((m) => m.metric_id)]),
  ];
  return ids.flatMap((id) => {
    const def = metricById(id);
    const percentile = metrics.get(`${r.comp_season}|${r.player_id}|${id}`)?.percentile;
    if (!def || percentile === undefined || percentile === null) return [];
    return [
      {
        metric_id: id,
        label: def.label,
        percentile,
        weight: c.weights.find((w) => w.metric_id === id)?.weight ?? null,
        min: c.mins.find((m) => m.metric_id === id)?.min ?? null,
      },
    ];
  });
}

function toRow(
  r: BaseRow,
  metrics: Map<string, MetricRow>,
  sortMetric: string | null,
  criteria: Criteria,
): PlayerSearchPage['items'][number] {
  const keyIds = r.position_group ? keyMetricIds(r.position_group) : [];
  const keyMetrics = keyIds.flatMap((id) => toKeyMetric(r, metrics, id));
  const [sorted] = sortMetric ? toKeyMetric(r, metrics, sortMetric) : [];
  return {
    player_id: r.player_id,
    name: r.name,
    nickname: r.nickname,
    comp_season: r.comp_season,
    team_id: r.team_id,
    team_name: r.team_name,
    position_group: r.position_group,
    role_label: r.role_label,
    minutes: r.minutes,
    matches: r.matches,
    age: r.age,
    score: r.score,
    matched: matchedMetrics(r, metrics, criteria),
    key_metrics: keyMetrics,
    ...(sorted ? { sort_metric: sorted } : {}),
  };
}
