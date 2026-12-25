/**
 * Fills midfield_style, player_rating and player_rating_metric from the player metric tables and events.
 *
 * Design position: a pure function of the loaded tables (idempotent: it clears its tables first). It must
 * run AFTER applyPlayerMetrics, whose figures it rates, and BEFORE applyTeamMetrics, because
 * position_strength reads the ratings of centre-backs and midfielders.
 */
import { join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import { METRICS_CATALOG } from '../../../../../packages/shared/src/metrics-catalog.ts';
import { RATING_GROUPS, RATINGS } from '../../../../../packages/shared/src/ratings.ts';
import { rows, sqlString } from '../../build/duck.ts';
import { defaultPlayerMetricConfig } from '../player/config.ts';
import type { PlayerMetricConfig } from '../player/config.ts';
import { createSeasonSql } from '../player/sql.ts';
import { MIDFIELD_MEASURES, midfieldGroup } from './midfield.ts';
import type { MidfieldExport } from './midfield.ts';
import {
  CREATE_MEMBER_SQL,
  CREATE_SCORE_SQL,
  CREATE_VALUE_SQL,
  INSERT_CB_MEMBERS_SQL,
  INSERT_RATING_METRIC_SQL,
  INSERT_RATING_SQL,
  INSERT_STYLE_SQL,
  SELECT_STYLE_SQL,
  createPercentileSql,
  createWeightSql,
  insertMembersSql,
} from './sql.ts';
import type { MemberRow, WeightRow } from './sql.ts';

export interface RatingCounts {
  ratings: number;
  ratingMetrics: number;
  midfielders: number;
  betweenRoles: number;
}

export interface RatingOptions {
  /** The exported 6 and 8 split. Absent = the style is measured but no midfielder is rated. */
  midfield?: MidfieldExport | undefined;
  /** The minutes bar, pool size and minimum attempts of the season percentiles. */
  config?: PlayerMetricConfig | undefined;
}

const TEMP_TABLES = [
  '_season',
  '_rating_member',
  '_rating_weight',
  '_rating_value',
  '_rating_pct',
  '_rating_score',
];
const OUTPUT_TABLES = ['player_rating_metric', 'player_rating', 'midfield_style'];

async function count(conn: DuckDBConnection, sql: string): Promise<number> {
  const r = await rows<{ n: string }>(conn, sql);
  return Number(r[0]?.n ?? 0);
}

function weightRows(config: PlayerMetricConfig): WeightRow[] {
  return RATING_GROUPS.flatMap((group) =>
    RATINGS[group].parts.flatMap((part) =>
      part.weights.map((w) => {
        const rate = METRICS_CATALOG.find((m) => m.id === w.metric_id)?.rate;
        return {
          group,
          part: part.id,
          share: part.share,
          metricId: w.metric_id,
          weight: w.weight,
          lowerBetter: w.direction === 'lower_better',
          denominator: rate?.denominator ?? null,
          minAttempts: rate ? (config.minRateAttempts[w.metric_id] ?? 1) : 0,
        };
      }),
    ),
  );
}

/** A midfielder's own group, and the other one too when between roles. */
async function midfieldMembers(
  conn: DuckDBConnection,
  midfield: MidfieldExport,
): Promise<MemberRow[]> {
  const style = await rows<Record<string, number> & { comp_season: string }>(
    conn,
    SELECT_STYLE_SQL,
  );
  return style.flatMap((row) => {
    const { group, betweenRoles } = midfieldGroup(
      MIDFIELD_MEASURES.map((m) => Number(row[m])),
      midfield,
    );
    const member = {
      compSeason: row.comp_season,
      playerId: Number(row['player_id']),
      betweenRoles,
    };
    const own: MemberRow = { ...member, group, isPrimary: true };
    if (!betweenRoles) return [own];
    return [own, { ...member, group: group === 'MID6' ? 'MID8' : 'MID6', isPrimary: false }];
  });
}

export async function applyRatings(
  conn: DuckDBConnection,
  options: RatingOptions = {},
): Promise<RatingCounts> {
  const config = options.config ?? defaultPlayerMetricConfig();
  for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  for (const t of OUTPUT_TABLES) await conn.run(`DELETE FROM ${t}`);

  try {
    await conn.run(createSeasonSql(config));
    await conn.run(INSERT_STYLE_SQL);
    await conn.run(CREATE_MEMBER_SQL);
    await conn.run(INSERT_CB_MEMBERS_SQL);
    if (options.midfield) {
      const members = await midfieldMembers(conn, options.midfield);
      if (members.length > 0) await conn.run(insertMembersSql(members));
    }
    for (const stmt of createWeightSql(weightRows(config))) await conn.run(stmt);
    await conn.run(CREATE_VALUE_SQL);
    await conn.run(createPercentileSql(config.minPoolSize));
    await conn.run(CREATE_SCORE_SQL);
    await conn.run(INSERT_RATING_SQL);
    await conn.run(INSERT_RATING_METRIC_SQL);
    return {
      ratings: await count(conn, 'SELECT count(*)::VARCHAR AS n FROM player_rating'),
      ratingMetrics: await count(conn, 'SELECT count(*)::VARCHAR AS n FROM player_rating_metric'),
      midfielders: await count(
        conn,
        `SELECT count(*)::VARCHAR AS n FROM player_rating WHERE is_primary AND rating_group <> 'CB'`,
      ),
      betweenRoles: await count(
        conn,
        'SELECT count(*)::VARCHAR AS n FROM player_rating WHERE is_primary AND between_roles',
      ),
    };
  } finally {
    for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  }
}

/** Writes what data/ml/ml/midfield fits from: one row of style measures per midfielder, no names. */
export async function exportMidfieldStyle(conn: DuckDBConnection, dir: string): Promise<number> {
  const target = join(dir, 'midfield_style.parquet');
  await conn.run(`COPY (${SELECT_STYLE_SQL}) TO ${sqlString(target)} (FORMAT parquet)`);
  return count(conn, `SELECT count(*)::VARCHAR AS n FROM (${SELECT_STYLE_SQL})`);
}
