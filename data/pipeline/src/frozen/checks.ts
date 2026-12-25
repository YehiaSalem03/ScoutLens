/**
 * What must hold before a frozen build may call itself finished.
 *
 * Design position: the build is only worth something if nothing on or after the freeze date reached it, so the
 * checks look at the finished database and at what each model says it was fitted on, not at what the build meant
 * to do. Every failure is returned, so one run names all of them.
 */
import { join } from 'node:path';
import { isByLeague, totalMatches } from '../../config/frozen.ts';
import type { FrozenSettings, LeagueSettings, PoolSizes } from '../../config/frozen.ts';
import { runChecks } from '../build/check.ts';
import { openDuck, rows } from '../build/duck.ts';
import type { FrozenLayout } from '../paths.ts';
import { CORE_MODELS, readJson, readModelIds } from './shipped.ts';

export interface DatabaseCounts {
  matches: number;
  lastMatchDay: string | null;
  shots: number;
  shotMatches: number;
  openShots: number;
  onTargetShots: number;
  onTargetMatches: number;
  moves: number;
  actions: number;
  playerMatches: number;
  /** player_vector rows per position group. */
  vectors: Record<string, number>;
}

export async function databaseCounts(
  duckdbPath: string,
  onTargetOutcomes: readonly string[],
): Promise<DatabaseCounts> {
  const duck = await openDuck(duckdbPath, true);
  try {
    const one = async (sql: string): Promise<string | null> => {
      const [r] = await rows<{ v: string | null }>(duck.conn, `SELECT (${sql})::VARCHAR AS v`);
      return r?.v ?? null;
    };
    const count = async (sql: string): Promise<number> => Number(await one(sql));
    const outcomes = onTargetOutcomes.map((o) => `'${o.replaceAll("'", "''")}'`).join(', ');
    const onTarget = `FROM shots WHERE outcome IN (${outcomes}) AND NOT is_penalty
      AND end_y IS NOT NULL AND end_z IS NOT NULL`;
    const vectors = await rows<{ g: string; n: string }>(
      duck.conn,
      'SELECT position_group AS g, count(*)::VARCHAR AS n FROM player_vector GROUP BY 1',
    );
    return {
      matches: await count('SELECT count(*) FROM matches'),
      lastMatchDay: await one('SELECT max(match_date) FROM matches'),
      shots: await count('SELECT count(*) FROM shots'),
      shotMatches: await count('SELECT count(DISTINCT match_id) FROM shots'),
      openShots: await count('SELECT count(*) FROM shots WHERE NOT is_penalty'),
      onTargetShots: await count(`SELECT count(*) ${onTarget}`),
      onTargetMatches: await count(`SELECT count(DISTINCT match_id) ${onTarget}`),
      moves: await count(
        `SELECT count(*) FROM events WHERE type IN ('Pass', 'Carry')
         AND x IS NOT NULL AND y IS NOT NULL AND end_x IS NOT NULL AND end_y IS NOT NULL`,
      ),
      actions: await count('SELECT count(*) FROM action_value'),
      playerMatches: await count(
        `SELECT count(*) FROM player_match pm JOIN matches m USING (match_id)
         JOIN (SELECT comp_season, player_id, any_value(position_group) AS position_group
               FROM player_season GROUP BY comp_season, player_id) ps
           ON ps.player_id = pm.player_id AND ps.comp_season = m.comp_season
         WHERE pm.minutes > 0 AND ps.position_group IS NOT NULL`,
      ),
      vectors: Object.fromEntries(vectors.map((v) => [v.g, Number(v.n)])),
    };
  } finally {
    duck.close();
  }
}

type Report = Record<string, unknown> & { context?: Record<string, unknown> };

/** Compares what each model says it was fitted on with what the database holds. */
async function reportCounts(layout: FrozenLayout, coreOnly: boolean): Promise<string[]> {
  const report = (model: string): Promise<Report> =>
    readJson<Report>(join(layout.reportsDir, model, 'metrics.json'));
  const num = (from: Record<string, unknown> | undefined, ...keys: string[]): number =>
    keys.reduce((sum, key) => sum + Number(from?.[key]), 0);
  const xg = (await report('xg')).context;
  const xgot = (await report('xgot')).context;
  const vaep = (await report('vaep')).context;
  const grid = await readJson<Record<string, unknown>>(
    join(layout.exportsDir, 'xt', 'xt_grid.json'),
  );
  const db = await databaseCounts(layout.duckdbPath, (xgot?.['on_target'] as string[]) ?? []);

  const compared: [string, number, number][] = [
    ['xg matches', num(xg, 'm_train', 'm_valid', 'm_test'), db.shotMatches],
    ['xg non-penalty shots', num(xg, 'n_train', 'n_valid', 'n_test'), db.openShots],
    ['xgot shots', num(xgot, 'n_shots_total'), db.shots],
    ['xgot on-target shots', num(xgot, 'n_train', 'n_valid', 'n_test'), db.onTargetShots],
    ['xgot matches', num(xgot, 'm_train', 'm_valid', 'm_test'), db.onTargetMatches],
    ['xt moves', num(grid, 'n_moves'), db.moves],
    ['xt shots', num(grid, 'n_shots'), db.openShots],
    ['vaep matches', num(vaep, 'n_matches'), db.matches],
    ['vaep actions', num(vaep, 'n_actions'), db.actions],
  ];
  if (!coreOnly) {
    const shrinkage = await report('shrinkage');
    const roles = await report('roles');
    const { groups } = await readJson<{ groups: Record<string, unknown> }>(
      join(layout.exportsDir, 'roles', 'roles.json'),
    );
    const fitted = Object.keys(groups).reduce((sum, g) => sum + (db.vectors[g] ?? 0), 0);
    compared.push(
      ['shrinkage player-matches', num(shrinkage, 'n_player_matches'), db.playerMatches],
      ['roles vectors', num(roles, 'n_player_seasons'), fitted],
    );
  }
  return compared
    .filter(([, said, held]) => said !== held)
    .map(([what, said, held]) => `${what}: the model used ${said}, the database holds ${held}`);
}

export async function frozenChecks(options: {
  layout: FrozenLayout;
  settings: FrozenSettings | LeagueSettings;
  shippedDir: string;
}): Promise<string[]> {
  const { layout, settings, shippedDir } = options;
  const failures: string[] = [];

  for (const r of await runChecks(layout.duckdbPath))
    if (r.status === 'fail') failures.push(`data check "${r.name}": ${r.detail}`);

  const duck = await openDuck(layout.duckdbPath, true);
  try {
    const [m] = await rows<{ n: string; last: string | null }>(
      duck.conn,
      'SELECT count(*)::VARCHAR AS n, max(match_date)::VARCHAR AS last FROM matches',
    );
    if (Number(m?.n) !== totalMatches(settings))
      failures.push(`matches: ${m?.n} in the database, expected ${totalMatches(settings)}`);
    if (!m?.last || m.last >= settings.freezeDate)
      failures.push(`the latest match is ${m?.last}, not before ${settings.freezeDate}`);

    const tables = await rows<{ name: string }>(
      duck.conn,
      `SELECT table_name AS name FROM duckdb_columns()
       WHERE column_name = 'match_id' AND table_name <> 'matches' ORDER BY 1`,
    );
    for (const { name } of tables) {
      const [r] = await rows<{ n: string }>(
        duck.conn,
        `SELECT count(*)::VARCHAR AS n FROM "${name}"
         WHERE match_id IS NULL OR match_id NOT IN (SELECT match_id FROM matches)`,
      );
      if (Number(r?.n) > 0) failures.push(`${name}: ${r?.n} row(s) from a match not in matches`);
    }

    const pools = await rows<{ c: string; g: string; n: number }>(
      duck.conn,
      `SELECT comp_season AS c, p.position_group AS g, max(m.pool_size)::INTEGER AS n
       FROM player_season_metric m
       JOIN (SELECT DISTINCT comp_season, player_id, position_group FROM player_season) p
         USING (comp_season, player_id)
       WHERE p.position_group IS NOT NULL GROUP BY 1, 2`,
    );
    // One league: its pools under its group names. Several: each league's own, under "league group".
    const sizesOf: [string, string | null, PoolSizes | null][] = isByLeague(settings)
      ? Object.entries(settings.leagues).map(([c, l]) => [`${c} `, c, l.poolSizes])
      : [['', null, settings.poolSizes]];
    for (const [name, compSeason, sizes] of sizesOf)
      for (const [group, expected] of Object.entries(sizes ?? {})) {
        const held =
          pools.find((p) => p.g === group && (compSeason === null || p.c === compSeason))?.n ?? 0;
        if (held !== expected)
          failures.push(`pool size of ${name}${group}: ${held} players, expected ${expected}`);
      }

    const ids = await readModelIds(
      layout.exportsDir,
      isByLeague(settings) ? CORE_MODELS : undefined,
    );
    const shipped = await readModelIds(shippedDir);
    for (const model of Object.keys(ids) as (keyof typeof ids)[])
      if (ids[model] !== 'none' && ids[model] === shipped[model])
        failures.push(`${model}: the frozen model id ${ids[model]} is the shipped one`);
    const [meta] = await rows<Record<string, string>>(
      duck.conn,
      'SELECT xg_model_id, xt_grid_id, roles_id FROM meta',
    );
    for (const [column, expected] of [
      ['xg_model_id', ids.xg],
      ['xt_grid_id', ids.xt],
      ['roles_id', ids.roles],
    ] as const)
      if (meta?.[column] !== expected)
        failures.push(`meta.${column} is ${meta?.[column]}, not the frozen ${expected}`);
  } finally {
    duck.close();
  }

  return [...failures, ...(await reportCounts(layout, isByLeague(settings)))];
}
