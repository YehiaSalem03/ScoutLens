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
import type { ShrinkagePriors } from '../../apply-models/shrinkage.ts';
import { rows } from '../../build/duck.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import type { PlayerMetricConfig } from './config.ts';
import { GAME_STATE_TEMP_TABLES, TIMELINE_SQL, insertStateMetricSql } from './game-state.ts';
import { applyShrinkage } from './shrinkage.ts';
import { INSERT_MATCH_METRIC_SQL, RELIABILITY_TEMP_TABLES, reliabilitySql } from './reliability.ts';
import {
  CREATE_SHOTS_SQL,
  CREATE_CREATION_SQL,
  COUNT_SQL,
  createPossessionSql,
  MATCH_COUNT_SQL,
  STATE_COUNT_SQL,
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
  matchMetricRows: number;
  reliabilityRows: number;
  timelineRows: number;
  stateMetricRows: number;
  shrunkRows: number;
}

const TEMP_TABLES = [
  '_ev',
  '_shots',
  '_poss',
  '_padj',
  '_sca',
  '_chain',
  '_season',
  '_catalog',
  '_totals',
  '_metric',
  ...RELIABILITY_TEMP_TABLES,
  ...GAME_STATE_TEMP_TABLES,
];
const OUTPUT_TABLES = [
  'player_season_metric',
  'player_vector',
  'heatmap_bins',
  'player_season',
  'player_match_metric',
  'metric_reliability',
  'match_state_timeline',
  'player_season_state_metric',
  'player_season_shrunk',
];

async function count(conn: DuckDBConnection, table: string): Promise<number> {
  const r = await rows<{ n: string }>(conn, `SELECT count(*)::VARCHAR AS n FROM ${table}`);
  return Number(r[0]?.n ?? 0);
}

export async function applyPlayerMetrics(
  conn: DuckDBConnection,
  config: PlayerMetricConfig = defaultPlayerMetricConfig(),
  shrinkage?: ShrinkagePriors,
): Promise<PlayerMetricCounts> {
  for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  for (const t of OUTPUT_TABLES) await conn.run(`DELETE FROM ${t}`);

  const [avail] = await rows<{ xg: string; xt: string; vaep: string }>(
    conn,
    `SELECT (SELECT count(xg) FROM shots)::VARCHAR AS xg, (SELECT count(xt_added) FROM events)::VARCHAR AS xt,
            (SELECT count(*) FROM action_value)::VARCHAR AS vaep`,
  );
  const available = {
    xg: Number(avail?.xg ?? 0) > 0,
    xt: Number(avail?.xt ?? 0) > 0,
    vaep: Number(avail?.vaep ?? 0) > 0,
  };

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
    inVector: m.inVector,
  }));
  const countIds = [
    ...METRICS_CATALOG.filter((m) => m.kind === 'per90').map((m) => m.id),
    ...SUPPORT_COUNT_IDS,
  ];
  for (const id of countIds) if (!(id in COUNT_SQL)) throw new Error(`no COUNT_SQL for ${id}`);
  // Metrics whose model (xG, xT or VAEP) was not applied have no counts, here as in the season table.
  const unavailable = METRICS_CATALOG.filter(
    (m) =>
      (m.needs === 'xg' && !available.xg) ||
      (m.needs === 'xt' && !available.xt) ||
      (m.needs === 'vaep' && !available.vaep),
  ).map((m) => m.id);
  const computable = (id: string): boolean => !unavailable.includes(id);
  const stateIds = METRICS_CATALOG.filter((m) => m.gameState && computable(m.id)).map((m) => m.id);

  try {
    await conn.run(createEvSql(config));
    // One progressive definition for the season metric and the pitch map: stamp it on events.
    await conn.run(
      `UPDATE events SET is_progressive = COALESCE((SELECT e.is_prog_pass OR e.is_prog_carry FROM _ev e WHERE e.event_id = events.event_id), FALSE)
       WHERE type IN ('Pass', 'Carry')`,
    );
    await conn.run(CREATE_SHOTS_SQL);
    for (const stmt of createPossessionSql(config)) await conn.run(stmt);
    for (const stmt of CREATE_CREATION_SQL) await conn.run(stmt);
    await conn.run(INSERT_PLAYER_SEASON_SQL);
    await conn.run(createSeasonSql(config));
    for (const stmt of createCatalogSql(catalogRows)) await conn.run(stmt);
    await conn.run(createTotalsSql(countIds));
    await conn.run(createMetricSql(available));
    await conn.run(insertMetricSql(config));
    await conn.run(INSERT_VECTOR_SQL);
    await conn.run(INSERT_HEATMAP_SQL);

    // Per-match counts, then split-half reliability from them.
    await conn.run(createTotalsSql(countIds.filter(computable), '_match_totals', MATCH_COUNT_SQL));
    await conn.run(INSERT_MATCH_METRIC_SQL);
    for (const stmt of reliabilitySql(config, unavailable)) await conn.run(stmt);

    // Empirical-Bayes estimates and intervals, from the committed priors; absent priors leave the table empty.
    const shrunkRows = shrinkage
      ? await applyShrinkage(conn, shrinkage, {
          minMinutes: config.shrinkageMinMinutes,
          minPoolSize: config.minPoolSize,
        })
      : 0;

    // Game state: score timeline, then the state-split metrics.
    for (const stmt of TIMELINE_SQL) await conn.run(stmt);
    await conn.run(createTotalsSql(stateIds, '_state_totals', STATE_COUNT_SQL));
    await conn.run(insertStateMetricSql(stateIds));
    return {
      playerSeasons: await count(conn, 'player_season'),
      metricRows: await count(conn, 'player_season_metric'),
      vectors: await count(conn, 'player_vector'),
      heatmapBins: await count(conn, 'heatmap_bins'),
      matchMetricRows: await count(conn, 'player_match_metric'),
      reliabilityRows: await count(conn, 'metric_reliability'),
      timelineRows: await count(conn, 'match_state_timeline'),
      stateMetricRows: await count(conn, 'player_season_state_metric'),
      shrunkRows,
    };
  } finally {
    for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  }
}
