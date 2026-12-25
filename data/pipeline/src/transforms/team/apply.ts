/**
 * Fills team_match, team_season, position_strength and the set-piece tables from the events,
 * shots, matches and player metric tables already in the database.
 *
 * Design position: a pure function of the loaded tables (idempotent: it clears its tables
 * first), run inside the build before the file is renamed into place. It must run AFTER
 * applyPlayerMetrics and applyRatings because position_strength reads their figures. The exact
 * Poisson-binomial xPts is done in TypeScript (SQL has no convolution), everything else is
 * SQL. xG/xT-derived columns are NULL, not 0, when the model was not applied.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { METRICS_CATALOG } from '../../../../../packages/shared/src/metrics-catalog.ts';
import { rows } from '../../build/duck.ts';
import { defaultTeamMetricConfig } from './config.ts';
import type { TeamMetricConfig } from './config.ts';
import {
  expectedPoints,
  outcomeProbs,
  poissonBinomial,
  poissonTotalOutcome,
  shiftGoals,
} from './probability.ts';
import { applySetPieces } from './set-pieces.ts';
import {
  CREATE_EV_SQL,
  CREATE_SHOTS_SQL,
  createHighTurnoverSql,
  INSERT_TEAM_SEASON_SQL,
  SELECT_SHOT_XG_SQL,
  SELECT_TEAM_MATCH_KEYS_SQL,
  UPDATE_PROB_SQL,
  createKeyMetricSql,
  createProbTableSql,
  insertPositionStrengthSql,
  insertProbSql,
  insertTeamMatchSql,
} from './sql.ts';
import type { ProbRow } from './sql.ts';

export interface TeamMetricCounts {
  teamMatches: number;
  teamSeasons: number;
  positionStrengths: number;
}

const TEMP_TABLES = ['_t_ev', '_t_shot', '_t_hto', '_t_prob', '_t_key'];
const INSERT_BATCH = 500;

async function count(conn: DuckDBConnection, table: string): Promise<number> {
  const r = await rows<{ n: string }>(conn, `SELECT count(*)::VARCHAR AS n FROM ${table}`);
  return Number(r[0]?.n ?? 0);
}

async function applyOutcomeProbabilities(
  conn: DuckDBConnection,
  cfg: TeamMetricConfig,
): Promise<void> {
  const shotRows = await rows<{ match_id: number; team_id: number; xg: number }>(
    conn,
    SELECT_SHOT_XG_SQL,
  );
  const xgByTeamMatch = new Map<string, number[]>();
  for (const s of shotRows) {
    const key = `${s.match_id}:${s.team_id}`;
    const list = xgByTeamMatch.get(key);
    if (list) list.push(s.xg);
    else xgByTeamMatch.set(key, [s.xg]);
  }
  const keys = await rows<{
    match_id: number;
    team_id: number;
    opp_id: number;
    own_goals_for: number;
  }>(conn, SELECT_TEAM_MATCH_KEYS_SQL);
  const ownGoals = new Map(keys.map((k) => [`${k.match_id}:${k.team_id}`, k.own_goals_for]));

  const out: ProbRow[] = keys.map((k) => {
    const mine = xgByTeamMatch.get(`${k.match_id}:${k.team_id}`) ?? [];
    const theirs = xgByTeamMatch.get(`${k.match_id}:${k.opp_id}`) ?? [];
    const myOg = k.own_goals_for;
    const theirOg = ownGoals.get(`${k.match_id}:${k.opp_id}`) ?? 0;
    const p = outcomeProbs(
      shiftGoals(poissonBinomial(mine), myOg),
      shiftGoals(poissonBinomial(theirs), theirOg),
    );
    const lambda = (xs: number[], og: number): number => xs.reduce((a, b) => a + b, 0) + og;
    const pois = poissonTotalOutcome(
      lambda(mine, myOg),
      lambda(theirs, theirOg),
      cfg.poissonMaxGoals,
    );
    return {
      matchId: k.match_id,
      teamId: k.team_id,
      ...p,
      xpts: expectedPoints(p),
      xptsPoisson: expectedPoints(pois),
    };
  });

  await conn.run(createProbTableSql());
  for (let i = 0; i < out.length; i += INSERT_BATCH)
    await conn.run(insertProbSql(out.slice(i, i + INSERT_BATCH)));
  await conn.run(UPDATE_PROB_SQL);
}

export async function applyTeamMetrics(
  conn: DuckDBConnection,
  config: TeamMetricConfig = defaultTeamMetricConfig(),
): Promise<TeamMetricCounts> {
  for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  for (const t of ['position_strength', 'team_season', 'team_match'])
    await conn.run(`DELETE FROM ${t}`);

  const [avail] = await rows<{ xg: string; xt: string }>(
    conn,
    `SELECT (SELECT count(xg) FROM shots)::VARCHAR AS xg, (SELECT count(xt_added) FROM events)::VARCHAR AS xt`,
  );
  const available = { xg: Number(avail?.xg ?? 0) > 0, xt: Number(avail?.xt ?? 0) > 0 };

  const keyPairs = METRICS_CATALOG.flatMap((m) => m.keyFor.map((g) => [g, m.id] as const));

  try {
    await conn.run(CREATE_EV_SQL);
    await conn.run(CREATE_SHOTS_SQL);
    await conn.run(createHighTurnoverSql(config));
    await conn.run(insertTeamMatchSql(config, available));
    if (available.xg) await applyOutcomeProbabilities(conn, config);
    await applySetPieces(conn, config.setPieces, available.xg);
    await conn.run(INSERT_TEAM_SEASON_SQL);
    for (const stmt of createKeyMetricSql(keyPairs)) await conn.run(stmt);
    await conn.run(insertPositionStrengthSql(config));
    return {
      teamMatches: await count(conn, 'team_match'),
      teamSeasons: await count(conn, 'team_season'),
      positionStrengths: await count(conn, 'position_strength'),
    };
  } finally {
    for (const t of TEMP_TABLES) await conn.run(`DROP TABLE IF EXISTS ${t}`);
  }
}
