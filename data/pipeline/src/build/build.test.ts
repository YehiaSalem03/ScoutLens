import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { METRICS_CATALOG } from '../../../../packages/shared/src/metrics-catalog.ts';
import { resolveScope } from '../../config/scopes.ts';
import type { Scope } from '../../config/scopes.ts';
import { createProvider } from '../cli.ts';
import { CoercionStats } from '../coerce.ts';
import { scopePaths } from '../paths.ts';
import type { ScopePaths } from '../paths.ts';
import { standardiseScope } from '../standardise/index.ts';
import { readManifest, syncScope, writeManifest } from '../sync.ts';
import { loadAppliedModels } from '../apply-models/index.ts';
import { buildDuckDb, dataVersionOf, schemaStatements } from './build.ts';
import { runChecks } from './check.ts';
import { openDuck, rows } from './duck.ts';

let dataDir = '';
beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'scoutlens-build-'));
});
afterAll(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

async function build(
  scope: Scope,
): Promise<{ paths: ScopePaths; dataVersion: string; counts: Record<string, number> }> {
  const paths = scopePaths(scope, dataDir);
  const provider = createProvider(scope, paths, { offline: false, stats: new CoercionStats() });
  await writeManifest(paths.manifestPath, await syncScope(scope, provider));
  await standardiseScope({ scope, provider, parquetDir: paths.parquetDir });
  const r = await buildDuckDb({
    parquetDir: paths.parquetDir,
    duckdbPath: paths.duckdbPath,
    manifest: await readManifest(paths.manifestPath),
  });
  return { paths, dataVersion: r.dataVersion, counts: r.counts };
}

async function query<T>(path: string, sql: string): Promise<T[]> {
  const duck = await openDuck(path, true);
  try {
    return await rows<T>(duck.conn, sql);
  } finally {
    duck.close();
  }
}

describe('schema', () => {
  it('splits into statements for every section 6 table', () => {
    const names = schemaStatements('CREATE TABLE a (x INT); -- c\nCREATE TABLE b (y INT);').length;
    expect(names).toBe(2);
  });
});

describe('fixture A build', () => {
  it('builds in under 30 s with the section 6 tables and the player and team metric tables populated', async () => {
    const started = Date.now();
    const { paths, counts } = await build(resolveScope('fixture', 'a'));
    expect(Date.now() - started).toBeLessThan(30_000);
    expect(counts).toMatchObject({
      meta: 1,
      competitions: 1,
      teams: 2,
      matches: 2,
      shots: 10,
      // Five in the first match's opening shot, two in each of the other nine.
      shot_player: 23,
      substitutions: 3,
      team_match_formation: 4,
      // Two matches, two sides each; one competition-season, two teams.
      team_match: 4,
      team_season: 2,
      // The 10 shots, and 2 teams x 2 sides x 7 types.
      shot_origin: 10,
      team_set_piece: 28,
      team_set_piece_taker: 2,
    });
    expect(counts['events']).toBe(357);
    for (const t of ['player_season', 'player_season_metric', 'heatmap_bins'])
      expect(counts[t], t).toBeGreaterThan(0);
    // Fixture players are well under the 900-minute bar: no vectors, but the tables exist and are queryable.
    const [v] = await query<{ n: string }>(
      paths.duckdbPath,
      'SELECT count(*)::VARCHAR AS n FROM player_vector',
    );
    expect(v?.n).toBe('0');
  }, 30_000);

  it('gives every shot a set-piece origin and every team all its types', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [r] = await query<{ origins: string; types: string }>(
      paths.duckdbPath,
      `SELECT (SELECT count(*) FROM shot_origin)::VARCHAR AS origins,
              (SELECT count(*) FROM team_set_piece)::VARCHAR AS types`,
    );
    // The 10 shots, and 2 teams x 2 sides x 7 types.
    expect(r).toEqual({ origins: '10', types: '28' });
  });

  it('team points match the recorded scores', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [r] = await query<{ bad: string }>(
      paths.duckdbPath,
      `SELECT count(*)::VARCHAR AS bad FROM team_match t JOIN matches m USING (match_id)
       WHERE t.gf <> CASE WHEN t.team_id = m.home_team_id THEN m.home_score ELSE m.away_score END`,
    );
    expect(r?.bad).toBe('0');
  });

  it('writes meta.data_version and the claimed/listed/retrieved coverage', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [m] = await query<{ data_version: string; xg_model_id: string; coverage: string }>(
      paths.duckdbPath,
      'SELECT data_version, xg_model_id, coverage::VARCHAR AS coverage FROM meta',
    );
    expect(m?.data_version).toMatch(/^[0-9a-f]{12}$/);
    expect(m?.xg_model_id).toBe('none');
    expect(JSON.parse(m?.coverage ?? '[]')).toEqual([
      { comp_season: '9001_1', claimed: 2, listed: 2, retrieved: 2 },
    ]);
  });

  it('rebuilding the same data gives the same data_version and skips standardise', async () => {
    const scope = resolveScope('fixture', 'a');
    const paths = scopePaths(scope, dataDir);
    const first = await query<{ v: string }>(
      paths.duckdbPath,
      'SELECT data_version AS v FROM meta',
    );
    const provider = createProvider(scope, paths, { offline: true });
    const std = await standardiseScope({ scope, provider, parquetDir: paths.parquetDir });
    expect(std.skipped).toBe(true);
    const again = await buildDuckDb({
      parquetDir: paths.parquetDir,
      duckdbPath: paths.duckdbPath,
      manifest: await readManifest(paths.manifestPath),
    });
    expect(again.dataVersion).toBe(first[0]?.v);
  });

  it('versions a build with ratings apart from one without, and by its midfield split', async () => {
    const { manifestPath } = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const manifest = await readManifest(manifestPath);
    const midfield = {
      midfield_id: 'midfield-test',
      measures: [],
      mean: [],
      sd: [],
      centroids: { MID6: [], MID8: [] },
    };
    const models = await loadAppliedModels();
    const rated = await dataVersionOf({ manifest, models: { ...models, midfield } });
    expect(await dataVersionOf({ manifest, models: { ...models, midfield }, ratings: false })).toBe(
      await dataVersionOf({ manifest, models, ratings: false }),
    );
    expect(
      await dataVersionOf({
        manifest,
        models: { ...models, midfield: { ...midfield, midfield_id: 'midfield-other' } },
      }),
    ).not.toBe(rated);
  });

  it('keeps UTF-8 names intact end to end', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [p] = await query<{ name: string }>(
      paths.duckdbPath,
      'SELECT name FROM players WHERE player_id = 90101',
    );
    expect(p?.name).toBe('Ñandú Synthetic901x1');
  });

  it('casts dates and timestamps, and stores competition metadata', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [m] = await query<{ d: string; t: string; stage: string }>(
      paths.duckdbPath,
      'SELECT match_date::VARCHAR AS d, source_last_updated::VARCHAR AS t, stage FROM matches WHERE match_id = 9000001',
    );
    expect(m).toMatchObject({ d: '2099-08-10', stage: 'Regular Season' });
    expect(m?.t.startsWith('2099-09-01 12:00:00')).toBe(true);
    const weeks = await query<{ match_id: number; match_week: number }>(
      paths.duckdbPath,
      'SELECT match_id, match_week FROM matches ORDER BY match_id',
    );
    expect(weeks.map((w) => Number(w.match_week))).toEqual([1, 2]);
    const cards = await query<{ card: string; n: number }>(
      paths.duckdbPath,
      'SELECT card, count(*)::INTEGER AS n FROM events WHERE card IS NOT NULL GROUP BY card ORDER BY card',
    );
    expect(cards.map((c) => [c.card, Number(c.n)])).toEqual([
      ['Red Card', 2],
      ['Second Yellow', 2],
      ['Yellow Card', 2],
    ]);
    const [prog] = await query<{ unset: number; pass_prog: number }>(
      paths.duckdbPath,
      `SELECT count(*) FILTER (WHERE type IN ('Pass', 'Carry') AND is_progressive IS NULL)::INTEGER AS unset,
              count(*) FILTER (WHERE type = 'Pass' AND is_progressive)::INTEGER AS pass_prog FROM events`,
    );
    expect(Number(prog?.unset)).toBe(0);
    expect(Number(prog?.pass_prog)).toBeGreaterThan(0);
    const [c] = await query<Record<string, unknown>>(
      paths.duckdbPath,
      'SELECT * FROM competitions',
    );
    expect(c).toMatchObject({
      comp_season: '9001_1',
      name: 'Synthetic League',
      season_name: '2099/00',
      kind: 'league',
      matches_claimed: 2,
      matches_ingested: 2,
    });
  });

  it('stores minutes, started and the mode position group per player-match', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [r] = await query<{ minutes: number; started: boolean; position_group: string }>(
      paths.duckdbPath,
      'SELECT minutes, started, position_group FROM player_match WHERE match_id = 9000001 AND player_id = 90102',
    );
    expect(r?.minutes).toBeCloseTo(5750 / 60, 6);
    expect(r).toMatchObject({ started: true, position_group: 'CB' });
  });

  it("stores the start position and each side's formation per match", async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [r] = await query<{ start_position: string | null }>(
      paths.duckdbPath,
      'SELECT start_position FROM player_match WHERE match_id = 9000001 AND player_id = 90102',
    );
    expect(r?.start_position).toBe('Right Back');
    const f = await query<{ formation: string }>(
      paths.duckdbPath,
      'SELECT formation FROM team_match_formation WHERE match_id = 9000001 ORDER BY team_id',
    );
    expect(f.map((x) => x.formation)).toEqual(['433', '433']);
  });

  it("loads each shot's freeze frame beside the shot", async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const [r] = await query<{ shots: string; keepers: string }>(
      paths.duckdbPath,
      `SELECT count(DISTINCT s.event_id)::VARCHAR AS shots,
         count(*) FILTER (WHERE p.is_keeper AND NOT p.is_teammate)::VARCHAR AS keepers
       FROM shot_player p JOIN shots s ON s.event_id = p.event_id AND s.match_id = p.match_id`,
    );
    expect(r).toEqual({ shots: '10', keepers: '10' });
  });

  it('events_home_frame flips away-team coordinates and keeps home-team ones', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const r = await query<{
      team_id: number;
      x: number;
      x_home: number;
      y: number;
      y_home: number;
    }>(
      paths.duckdbPath,
      "SELECT team_id, x, x_home, y, y_home FROM events_home_frame WHERE match_id = 9000001 AND type = 'Pass' AND x IS NOT NULL",
    );
    expect(r.length).toBeGreaterThan(40);
    for (const e of r) {
      if (e.team_id === 901) expect([e.x_home, e.y_home]).toEqual([e.x, e.y]);
      else expect([e.x_home, e.y_home]).toEqual([120 - e.x, 80 - e.y]);
    }
  });

  it('passes the data checks', async () => {
    const paths = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const results = await runChecks(paths.duckdbPath);
    expect(results.filter((r) => r.status !== 'pass')).toEqual([]);
  });
});

describe('fixture B build (two competitions)', () => {
  it('holds both competitions, and a player shared by both is one players row with two matches', async () => {
    const { paths } = await build(resolveScope('fixture', 'b'));
    const comps = await query<{ comp_season: string }>(
      paths.duckdbPath,
      'SELECT comp_season FROM competitions ORDER BY 1',
    );
    expect(comps.map((c) => c.comp_season)).toEqual(['9001_1', '9002_1']);
    const [n] = await query<{ n: string }>(
      paths.duckdbPath,
      'SELECT count(*)::VARCHAR AS n FROM players WHERE player_id = 90106',
    );
    expect(n?.n).toBe('1');
    const pm = await query<{ match_id: number; team_id: number }>(
      paths.duckdbPath,
      'SELECT match_id, team_id FROM player_match WHERE player_id = 90106 ORDER BY match_id',
    );
    expect(pm).toEqual([
      { match_id: 9100001, team_id: 901 },
      { match_id: 9200001, team_id: 903 },
    ]);
  });

  it('writes one reliability row per metric and competition-season, with no minutes when r is not above 0', async () => {
    const paths = scopePaths(resolveScope('fixture', 'b'), dataDir);
    const r = await query<{ comp_season: string; n: string; bad: string }>(
      paths.duckdbPath,
      `SELECT comp_season, count(*)::VARCHAR AS n,
              count(*) FILTER (WHERE r_half <= 0 AND minutes_to_reliable IS NOT NULL)::VARCHAR AS bad
       FROM metric_reliability GROUP BY comp_season ORDER BY 1`,
    );
    expect(r.map((x) => [x.comp_season, Number(x.n), Number(x.bad)])).toEqual([
      ['9001_1', METRICS_CATALOG.length, 0],
      ['9002_1', METRICS_CATALOG.length, 0],
    ]);
  });

  it('splits every player-season across the three game states without losing minutes', async () => {
    const paths = scopePaths(resolveScope('fixture', 'b'), dataDir);
    const r = await query<{ player_id: number; split: number; played: number }>(
      paths.duckdbPath,
      `SELECT s.player_id, s.split, p.played FROM (
         SELECT comp_season, player_id, sum(minutes) AS split
         FROM player_season_state_metric WHERE metric_id = 'np_shots' GROUP BY comp_season, player_id) s
       JOIN (SELECT comp_season, player_id, sum(minutes) AS played FROM player_season GROUP BY comp_season, player_id) p
         ON p.comp_season = s.comp_season AND p.player_id = s.player_id`,
    );
    expect(r.length).toBeGreaterThan(0);
    for (const x of r)
      expect(Math.abs(x.split - x.played), `player ${x.player_id}`).toBeLessThanOrEqual(1);
  });

  it('a fixture build never touches the real build path', () => {
    const fixture = scopePaths(resolveScope('fixture', 'a'), dataDir);
    const real = scopePaths(resolveScope('pl1516'), dataDir);
    expect(fixture.duckdbPath).not.toBe(real.duckdbPath);
    expect(fixture.rawDir).not.toBe(real.rawDir);
  });
});

describe('build with the exported xG and xT models', () => {
  it('populates shots.xg and events.xt_added and records both ids in meta', async () => {
    const scope = resolveScope('fixture', 'a');
    const paths = scopePaths(scope, await mkdtemp(join(tmpdir(), 'scoutlens-models-')));
    const provider = createProvider(scope, paths, { offline: false, stats: new CoercionStats() });
    await writeManifest(paths.manifestPath, await syncScope(scope, provider));
    await standardiseScope({ scope, provider, parquetDir: paths.parquetDir });
    const models = await loadAppliedModels();
    const manifest = await readManifest(paths.manifestPath);
    const built = await buildDuckDb({
      parquetDir: paths.parquetDir,
      duckdbPath: paths.duckdbPath,
      manifest,
      models,
    });
    const plain = await buildDuckDb({
      parquetDir: paths.parquetDir,
      duckdbPath: `${paths.duckdbPath}.plain`,
      manifest,
    });
    expect(built.dataVersion).not.toBe(plain.dataVersion);

    const [meta] = await query<{ xg_model_id: string; xt_grid_id: string }>(
      paths.duckdbPath,
      'SELECT xg_model_id, xt_grid_id FROM meta',
    );
    expect(meta?.xg_model_id).toBe(models.xg.modelId);
    expect(meta?.xt_grid_id).toBe(models.xt.grid_id);

    const [shots] = await query<{ n: string; missing: string; bad: string }>(
      paths.duckdbPath,
      `SELECT count(*)::VARCHAR AS n, count(*) FILTER (WHERE xg IS NULL)::VARCHAR AS missing,
              count(*) FILTER (WHERE xg <= 0 OR xg >= 1)::VARCHAR AS bad FROM shots`,
    );
    expect(shots).toEqual({ n: '10', missing: '0', bad: '0' });

    const [ev] = await query<{
      moves: string;
      unset: string;
      failed_nonzero: string;
      other_set: string;
    }>(
      paths.duckdbPath,
      `SELECT count(*) FILTER (WHERE type IN ('Pass','Carry'))::VARCHAR AS moves,
              count(*) FILTER (WHERE type IN ('Pass','Carry') AND xt_added IS NULL)::VARCHAR AS unset,
              count(*) FILTER (WHERE type = 'Pass' AND outcome <> 'Complete' AND xt_added <> 0)::VARCHAR AS failed_nonzero,
              count(*) FILTER (WHERE type NOT IN ('Pass','Carry') AND xt_added IS NOT NULL)::VARCHAR AS other_set
       FROM events`,
    );
    expect(Number(ev?.moves)).toBeGreaterThan(0);
    expect(ev?.failed_nonzero).toBe('0');
    expect(ev?.other_set).toBe('0');
    // A move can only be NULL if the source gave it no end point.
    const [nulls] = await query<{ n: string }>(
      paths.duckdbPath,
      `SELECT count(*)::VARCHAR AS n FROM events WHERE type IN ('Pass','Carry') AND xt_added IS NULL
         AND (outcome = 'Complete' OR type = 'Carry') AND end_x IS NOT NULL AND end_y IS NOT NULL AND x IS NOT NULL`,
    );
    expect(nulls?.n).toBe('0');
  }, 30_000);
});
