/**
 * Fills player_season, player_season_metric, player_vector and heatmap_bins from the events
 * and lineups already in the database.
 *
 * Design position: a pure function of the loaded tables (idempotent: it clears the four
 * tables first), run inside the build before the file is renamed into place, so the API
 * never sees a half-computed season. Metrics that need the xG model or xT grid are NULL,
 * not zero, when the model was not applied: a 0 would rank everyone equal and look real.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import {
  METRICS_CATALOG,
  SUPPORT_COUNT_IDS,
} from '../../../../../packages/shared/src/metrics-catalog.ts';
import { rows } from '../../build/duck.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import type { PlayerMetricConfig } from './config.ts';
import {
  CREATE_SHOTS_SQL,
  COUNT_SQL,
  INSERT_HEATMAP_SQL,
  INSERT_PLAYER_SEASON_SQL,
  INSERT_VECTOR_SQL,
  createCatalogSql,
  createEvSql,
  createMetricSql,
  createSeasonSql,
  createTotalsSql,
  insertMetricSql,
} from './sql.ts';

export interface PlayerMetricCounts {
  playerSeasons: number;
  metricRows: number;
  vectors: number;
  heatmapBins: number;
}

const TEMP_TABLES = ['_ev', '_shots', '_season', '_catalog', '_totals', '_metric'];

async function count(conn: DuckDBConnection, table: string): Promise<number> {
  const r = await rows<{ n: string }>(conn, `SELECT count(*)::VARCHAR AS n FROM ${table}`);
  return Number(r[0]?.n ?? 0);
}

export async function applyPlayerMetrics(
  conn: DuckDBConnection,
  config: PlayerMetricConfig = defaultPlayerMetricConfig(),
): Promise<PlayerMetricCounts> {
  for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  for (const t of ['player_season_metric', 'player_vector', 'heatmap_bins', 'player_season'])
    await conn.run(`DELETE FROM ${t}`);

  const [avail] = await rows<{ xg: string; xt: string }>(
    conn,
    `SELECT (SELECT count(xg) FROM shots)::VARCHAR AS xg, (SELECT count(xt_added) FROM events)::VARCHAR AS xt`,
  );
  const available = { xg: Number(avail?.xg ?? 0) > 0, xt: Number(avail?.xt ?? 0) > 0 };

  const catalogRows = METRICS_CATALOG.map((m, i) => ({
    id: m.id,
    ord: i,
    kind: m.kind,
    polarity: m.polarity,
    groups: m.groups,
    num: m.rate?.numerator ?? null,
    den: m.rate?.denominator ?? null,
    minAttempts: m.kind === 'rate' ? (config.minRateAttempts[m.id] ?? 1) : 0,
    needs: m.needs,
  }));
  const countIds = [
    ...METRICS_CATALOG.filter((m) => m.kind === 'per90').map((m) => m.id),
    ...SUPPORT_COUNT_IDS,
  ];
  for (const id of countIds) if (!(id in COUNT_SQL)) throw new Error(`no COUNT_SQL for ${id}`);

  try {
    await conn.run(createEvSql(config));
    await conn.run(CREATE_SHOTS_SQL);
    await conn.run(INSERT_PLAYER_SEASON_SQL);
    await conn.run(createSeasonSql(config));
    for (const stmt of createCatalogSql(catalogRows)) await conn.run(stmt);
    await conn.run(createTotalsSql(countIds));
    await conn.run(createMetricSql(available));
    await conn.run(insertMetricSql(config));
    await conn.run(INSERT_VECTOR_SQL);
    await conn.run(INSERT_HEATMAP_SQL);
    return {
      playerSeasons: await count(conn, 'player_season'),
      metricRows: await count(conn, 'player_season_metric'),
      vectors: await count(conn, 'player_vector'),
      heatmapBins: await count(conn, 'heatmap_bins'),
    };
  } finally {
    for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  }
}
