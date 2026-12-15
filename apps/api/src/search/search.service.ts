/**
 * Player search over `player_season`.
 *
 * Design position: the unit of a result is a player-season (one player in one competition-season),
 * because percentiles exist per competition-season and a mid-season transfer must not show twice.
 * Every value that comes from a client is bound as a parameter; the only interpolated SQL is
 * chosen from closed whitelists (sort column, direction) or is a validated integer (paging).
 */
import { Inject, Injectable } from '@nestjs/common';
import { keyMetricIds, metricById, type PositionGroupId } from '@scoutlens/shared';
import { DuckDbService, type Db, type SqlValue } from '../data/duckdb.service';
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
    const base = baseFilters(query);
    const filtered = [...base.where, ...ageFilters(query)];
    const params = [...base.params, ...ageParams(query)];

    const sortMetric = metricById(query.sort) ? query.sort : null;
    const dir = query.dir === 'asc' ? 'ASC' : 'DESC';
    // A metric sort orders by the raw value across positions, as a season total or per 90. A
    // player under the per-90 minutes bar has a NULL per-90, which sorts last. A rate metric has
    // no per-90 (its percentage is its total) and a handful of attempts makes a meaningless 100%,
    // so only players who qualified for a percentile are ranked.
    const sortKind = sortMetric ? metricById(sortMetric)?.kind : undefined;
    const sortExpr = sortMetric
      ? sortKind === 'rate'
        ? 'CASE WHEN sm.percentile IS NULL THEN NULL ELSE sm.total END'
        : query.basis === 'per90'
          ? 'sm.per90'
          : 'sm.total'
      : {
          name: 'lower(strip_accents(p.name))',
          minutes: 'ps.minutes',
          matches: 'ps.matches',
          age: 'ps.age',
        }[query.sort as 'name' | 'minutes' | 'matches' | 'age'];
    const sortJoin = sortMetric
      ? 'LEFT JOIN player_season_metric sm ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = ?'
      : '';
    const sortParams: SqlValue[] = sortMetric ? [sortMetric] : [];

    const offset = (query.page - 1) * query.pageSize;
    const rows = await db.all<BaseRow>(
      `WITH ${PLAYER_SEASON_CTE}
       SELECT ps.player_id, p.name, p.nickname, ps.comp_season, ps.team_id, t.name AS team_name,
              ps.position_group, ps.role_label, ps.minutes, ps.matches, ps.age,
              (count(*) OVER ())::INTEGER AS total
       ${FROM_CLAUSE}
       ${sortJoin}
       ${whereSql(filtered)}
       ORDER BY ${sortExpr} ${dir} NULLS LAST, lower(strip_accents(p.name)) ASC, ps.player_id ASC
       LIMIT ${query.pageSize} OFFSET ${offset}`,
      [...sortParams, ...params],
    );

    let total = rows[0]?.total ?? 0;
    // An out-of-range page returns no rows, so the window count is lost: ask again.
    if (rows.length === 0 && query.page > 1) {
      const [c] = await db.all<{ n: number }>(
        `WITH ${PLAYER_SEASON_CTE} SELECT count(*)::INTEGER AS n ${FROM_CLAUSE} ${whereSql(filtered)}`,
        params,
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
      items: rows.map((r) => toRow(r, metrics, sortMetric)),
      page: query.page,
      page_size: query.pageSize,
      total,
      sort: query.sort,
      dir: query.dir,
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

function toRow(
  r: BaseRow,
  metrics: Map<string, MetricRow>,
  sortMetric: string | null,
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
    key_metrics: keyMetrics,
    ...(sorted ? { sort_metric: sorted } : {}),
  };
}
