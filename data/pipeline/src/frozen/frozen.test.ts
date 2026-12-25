/**
 * The frozen build on the synthetic fixtures, with the two matches moved to either side of the freeze date and the
 * Python fits replaced by a stub that writes model files the way the fits do.
 */
import { symlinkSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FROZEN_SETTINGS } from '../../config/frozen.ts';
import type { FrozenSettings, LeagueSettings } from '../../config/frozen.ts';
import { resolveScope } from '../../config/scopes.ts';
import { loadAppliedModels, loadCoreModels, loadRolesFrom } from '../apply-models/index.ts';
import { buildDuckDb } from '../build/build.ts';
import { openDuck, rows, sqlString } from '../build/duck.ts';
import { assertInsideFrozen, frozenLayout, frozenPaths, REPO_ROOT } from '../paths.ts';
import type { FrozenLayout } from '../paths.ts';
import type { DataProvider, MatchRef } from '../providers/data-provider.ts';
import { StatsBombOpenProvider } from '../providers/statsbomb-open.ts';
import { readManifest, syncScope } from '../sync.ts';
import { fixtureDir } from '../test-support.ts';
import { defaultPlayerMetricConfig } from '../transforms/player/index.ts';
import { FileTransport } from '../transport.ts';
import { buildFrozen } from './build.ts';
import type { FrozenBuildOptions, PythonRunner } from './build.ts';
import { databaseCounts } from './checks.ts';
import { compareDbSummary, compareExports, databaseDifferences } from './compare.ts';
import { fingerprint, fingerprintChanges } from './fingerprint.ts';
import { beforeDate } from './provider.ts';
import { verifyFrozen } from './verify.ts';

const SHIPPED = join(REPO_ROOT, 'data', 'ml', 'exports');
const DECEMBER = 9000001;
const JANUARY = 9000002;
const SCOPE = resolveScope('fixture', 'a');
const ON_TARGET = ['Goal', 'Saved', 'Saved to Post'];
const git = () => ({ commit: 'abc1234def', dirty: false });

const SETTINGS: FrozenSettings = {
  ...FROZEN_SETTINGS,
  scope: 'fixture',
  expectedMatches: 1,
  minMinutesLeague: 1,
  minPoolSize: 2,
  poolSizes: { GK: 0, CB: 0, FB: 0, DM_CM: 0, AM_W: 0, ST: 0 },
};

const temp: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'scoutlens-frozen-'));
  temp.push(dir);
  return dir;
}
afterAll(async () => {
  for (const dir of temp) await rm(dir, { recursive: true, force: true });
});

const json = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf8')) as T;
const writeJson = async (path: string, value: unknown): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value));
};

type Match = Record<string, unknown>;
const matchList = (raw: string): string => join(raw, 'matches', '9001', '1.json');

async function editMatch(raw: string, id: number, change: Match): Promise<void> {
  const list = await json<Match[]>(matchList(raw));
  await writeJson(
    matchList(raw),
    list.map((m) => (m['match_id'] === id ? { ...m, ...change } : m)),
  );
}

const provider = (raw: string): DataProvider =>
  new StatsBombOpenProvider({
    transport: new FileTransport(raw),
    rawDir: raw,
    offline: true,
    id: 'fixture-a',
  });

/** A raw cache with one match on the last day before the freeze and one on the freeze date. */
async function rawCache(): Promise<string> {
  const base = await tempDir();
  const source = join(base, 'source');
  await cp(fixtureDir('a'), source, { recursive: true });
  await editMatch(source, DECEMBER, { match_date: '2015-12-31' });
  await editMatch(source, JANUARY, { match_date: '2016-01-01' });
  const raw = join(base, 'raw');
  await syncScope(
    SCOPE,
    new StatsBombOpenProvider({
      transport: new FileTransport(source),
      rawDir: raw,
      id: 'fixture-a',
    }),
  );
  // Sync never asks for the competition names; standardise does, and reads only the cache.
  await cp(join(source, 'competitions.json'), join(raw, 'competitions.json'));
  return raw;
}

const ID_FILES: Record<string, [string, string, string][]> = {
  xg: [['manifest.json', 'shipped_model_id', 'xg-lr-00000001']],
  xgot: [['manifest.json', 'shipped_model_id', 'xgot-lr-00000002']],
  xt: [['xt_grid.json', 'grid_id', 'xt-00000003']],
  vaep: [['manifest.json', 'model_id', 'vaep-xgb-00000004']],
  shrinkage: [['priors.json', 'model_id', 'shrink-eb-00000005']],
  similarity: [
    ['manifest.json', 'similarity_id', 'sim-nwc-00000006'],
    ['whitening.json', 'similarity_id', 'sim-nwc-00000006'],
  ],
  roles: [['roles.json', 'roles_id', 'roles-00000007']],
};

const flag = (args: string[], name: string): string => args[args.indexOf(name) + 1] as string;

/** Writes what each model says it was fitted on, counted from the database the stub was given. */
async function writeReports(args: string[]): Promise<void> {
  const exports = dirname(flag(args, '--exports'));
  const reports = dirname(flag(args, '--reports'));
  const db = await databaseCounts(
    join(dirname(flag(args, '--parquet')), 'scoutlens.duckdb'),
    ON_TARGET,
  );
  const rolesPath = join(exports, 'roles', 'roles.json');
  const { groups } = (await exists(rolesPath))
    ? await json<{ groups: Record<string, unknown> }>(rolesPath)
    : { groups: {} };
  const report = (model: string, body: unknown) =>
    writeJson(join(reports, model, 'metrics.json'), body);
  await report('xg', {
    context: {
      m_train: db.shotMatches,
      m_valid: 0,
      m_test: 0,
      n_train: db.openShots,
      n_valid: 0,
      n_test: 0,
    },
  });
  await report('xgot', {
    context: {
      on_target: ON_TARGET,
      n_shots_total: db.shots,
      m_train: db.onTargetMatches,
      m_valid: 0,
      m_test: 0,
      n_train: db.onTargetShots,
      n_valid: 0,
      n_test: 0,
    },
  });
  await report('vaep', { context: { n_matches: db.matches, n_actions: db.actions } });
  await report('shrinkage', { n_player_matches: db.playerMatches });
  await report('roles', {
    n_player_seasons: Object.keys(groups).reduce((n, g) => n + (db.vectors[g] ?? 0), 0),
  });
  const gridPath = join(exports, 'xt', 'xt_grid.json');
  await writeJson(gridPath, {
    ...(await json<object>(gridPath)),
    n_moves: db.moves,
    n_shots: db.openShots,
  });
}

/** Stands in for `python -m ml`: the committed exports under new ids, then the reports. */
function stubPython(calls: string[][] = [], skip: string[] = []): PythonRunner {
  return async (args) => {
    calls.push(args);
    const model = args[0] as string;
    if (skip.includes(model)) return;
    const target = flag(args, '--exports');
    await mkdir(target, { recursive: true });
    for (const name of await readdir(join(SHIPPED, model)))
      if (name !== 'labels.json') await cp(join(SHIPPED, model, name), join(target, name));
    for (const [file, field, id] of ID_FILES[model] ?? [])
      await writeJson(join(target, file), {
        ...(await json<object>(join(target, file))),
        [field]: id,
      });
    if (model === 'roles') await writeReports(args);
  };
}

async function options(raw: string, more: Partial<FrozenBuildOptions> = {}) {
  const data = await tempDir();
  await writeJson(join(data, 'build', 'app.json'), { normal: true });
  const layout = frozenPaths(data);
  return {
    settings: SETTINGS,
    scope: SCOPE,
    provider: provider(raw),
    layout,
    frozenRoot: layout.root,
    shippedDir: SHIPPED,
    protectedPaths: [join(data, 'build')],
    python: stubPython(),
    git,
    ...more,
  };
}

/** DuckDB sums in parallel, so the last bits of a float may differ between two equal builds. */
const rounded = (_key: string, value: unknown): unknown =>
  typeof value === 'number' ? Number(value.toFixed(9)) : value;

/** Every row of every table and Parquet file, without the build time. */
async function contents(layout: FrozenLayout): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const duck = await openDuck(layout.duckdbPath, true);
  const sorted = async (sql: string): Promise<string[]> =>
    (await rows<Record<string, unknown>>(duck.conn, sql))
      .map((r) => JSON.stringify({ ...r, built_at: undefined }, rounded))
      .sort();
  try {
    const tables = await rows<{ name: string }>(
      duck.conn,
      'SELECT table_name AS name FROM duckdb_tables() ORDER BY 1',
    );
    for (const { name } of tables) out[name] = await sorted(`SELECT * FROM "${name}"`);
    const parquet = (await readdir(layout.parquetDir, { recursive: true }))
      .filter((f) => f.endsWith('.parquet'))
      .sort();
    for (const file of parquet)
      out[file] = await sorted(
        `SELECT * FROM read_parquet(${sqlString(join(layout.parquetDir, file))})`,
      );
  } finally {
    duck.close();
  }
  return out;
}

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

async function poolSizes(layout: FrozenLayout): Promise<FrozenSettings['poolSizes']> {
  const duck = await openDuck(layout.duckdbPath, true);
  try {
    const found = await rows<{ g: string; n: number }>(
      duck.conn,
      `SELECT p.position_group AS g, max(m.pool_size)::INTEGER AS n FROM player_season_metric m
       JOIN player_season p USING (comp_season, player_id)
       WHERE p.position_group IS NOT NULL GROUP BY 1`,
    );
    const sizes = { ...SETTINGS.poolSizes };
    for (const { g, n } of found) sizes[g as keyof typeof sizes] = n;
    return sizes;
  } finally {
    duck.close();
  }
}

async function percentiles(layout: FrozenLayout): Promise<number> {
  const duck = await openDuck(layout.duckdbPath, true);
  try {
    const [r] = await rows<{ n: string }>(
      duck.conn,
      'SELECT count(percentile)::VARCHAR AS n FROM player_season_metric',
    );
    return Number(r?.n);
  } finally {
    duck.close();
  }
}

/** Fixture pools differ from the protocol's, so the sizes come from a first build that fails only on them. */
let settings = SETTINGS;
let baseline: Record<string, string[]> = {};
let raw = '';
beforeAll(async () => {
  raw = await rawCache();
  const probe = await options(raw);
  await expect(buildFrozen(probe)).rejects.toThrow(/pool size of/);
  settings = { ...SETTINGS, poolSizes: await poolSizes(probe.layout) };
  const o = await options(raw, { settings });
  await buildFrozen(o);
  baseline = await contents(o.layout);
}, 120_000);

async function built(rawDir: string): Promise<Record<string, string[]>> {
  const o = await options(rawDir, { settings });
  await buildFrozen(o);
  return contents(o.layout);
}

describe('frozen build', { timeout: 60_000 }, () => {
  it('fits in order, with the shipped choices and settings, and stamps the result last', async () => {
    const calls: string[][] = [];
    const o = await options(raw, { settings, python: stubPython(calls) });
    const stamp = await buildFrozen(o);
    expect(calls.map((c) => c[0])).toEqual([
      'xg',
      'xgot',
      'xt',
      'vaep',
      'shrinkage',
      'similarity',
      'roles',
    ]);
    const call = (model: string): string => (calls.find((c) => c[0] === model) ?? []).join(' ');
    expect(call('xg')).toContain('--no-cache --winner lr');
    expect(call('vaep')).toContain('data.xt_grid=');
    expect(call('shrinkage')).toContain('--metrics ');
    expect(call('similarity')).toContain(
      '--ship noise_whitened_cosine --set evaluate.min_half_minutes=225 --set evaluate.sensitivity_minutes=[450]',
    );
    expect(call('roles')).toContain('--no-doc');
    const labels = await json<Record<string, object>>(
      join(o.layout.exportsDir, 'roles', 'labels.json'),
    );
    expect(Object.values(labels).every((g) => !('labels' in g))).toBe(true);

    expect(stamp.counts['matches']).toBe(1);
    expect(stamp.modelIds.xg).toBe('xg-lr-00000001');
    expect(await json(o.layout.stampPath)).toEqual(stamp);
  });

  it('leaves every table equal when the January match changes, breaks or goes', async () => {
    const changed = await rawCache();
    await editMatch(changed, JANUARY, { home_score: 9, away_score: 9 });
    await cp(
      join(changed, 'events', `${DECEMBER}.json`),
      join(changed, 'events', `${JANUARY}.json`),
    );
    expect(await built(changed)).toEqual(baseline);

    const damaged = await rawCache();
    for (const folder of ['events', 'lineups'])
      await writeFile(join(damaged, folder, `${JANUARY}.json`), 'not json');
    expect(await built(damaged)).toEqual(baseline);

    const removed = await rawCache();
    const list = await json<Match[]>(matchList(removed));
    await writeJson(
      matchList(removed),
      list.filter((m) => m['match_id'] !== JANUARY),
    );
    for (const folder of ['events', 'lineups']) await rm(join(removed, folder, `${JANUARY}.json`));
    expect(await built(removed)).toEqual(baseline);
  });

  it('comes out different when the December match changes', async () => {
    const changed = await rawCache();
    await editMatch(changed, DECEMBER, { home_score: 9 });
    expect(await built(changed)).not.toEqual(baseline);
  });

  it('applies the frozen settings to the percentiles', async () => {
    const low = await options(raw, { settings });
    await buildFrozen(low);
    expect(await percentiles(low.layout)).toBeGreaterThan(0);
    const high = await options(raw, { settings: { ...settings, minPoolSize: 1000 } });
    await buildFrozen(high);
    expect(await percentiles(high.layout)).toBe(0);
  });

  it('stops on the wrong number of matches and removes an old stamp and comparison', async () => {
    const o = await options(raw, { settings: { ...settings, expectedMatches: 2 } });
    await writeJson(o.layout.stampPath, { old: true });
    await writeJson(o.layout.comparisonPath, { old: true });
    await expect(buildFrozen(o)).rejects.toThrow(/1 matches before 2016-01-01, expected 2/);
    expect(await exists(o.layout.stampPath)).toBe(false);
    expect(await exists(o.layout.comparisonPath)).toBe(false);
  });

  it('stops when a frozen model file is missing', async () => {
    const o = await options(raw, { settings, python: stubPython([], ['similarity']) });
    await expect(buildFrozen(o)).rejects.toThrow(/no similarity export/);
    const empty = await tempDir();
    await expect(loadRolesFrom(empty)).rejects.toThrow(/no roles export/);
    await expect(loadAppliedModels(empty)).rejects.toThrow(/no similarity export/);
  });

  it('fails a model that was fitted on other rows, and lists every failure', async () => {
    const inner = stubPython();
    const o = await options(raw, {
      settings: { ...settings, poolSizes: { ...settings.poolSizes, GK: 99 } },
      python: async (args) => {
        await inner(args);
        if (args[0] !== 'roles') return;
        const path = join(dirname(flag(args, '--reports')), 'shrinkage', 'metrics.json');
        await writeJson(path, { n_player_matches: 1 });
      },
    });
    await expect(buildFrozen(o)).rejects.toThrow(
      /pool size of GK[\s\S]*shrinkage player-matches: the model used 1/,
    );
    expect(await exists(o.layout.stampPath)).toBe(false);
  });

  it('fails when the normal build changed while it ran', async () => {
    const inner = stubPython();
    const o = await options(raw, { settings });
    const normal = o.protectedPaths[0] as string;
    o.python = async (args) => {
      await inner(args);
      await writeJson(join(normal, 'app.json'), { normal: false });
    };
    await expect(buildFrozen(o)).rejects.toThrow(/must not touch this file, but it was changed/);
    expect(await exists(o.layout.stampPath)).toBe(false);
  });

  it('is verified against a copy with the later match damaged, leaving the raw cache alone', async () => {
    const o = await options(raw, { settings });
    const verify = { ...o, rawDir: raw, providerFor: provider };
    await expect(verifyFrozen(verify)).rejects.toThrow(/Run data:frozen first/);
    await buildFrozen(o);
    await expect(
      verifyFrozen({ ...verify, git: () => ({ commit: 'other', dirty: false }) }),
    ).rejects.toThrow(/not this one/);

    const before = await fingerprint([raw]);
    const lines: string[] = [];
    const same = await verifyFrozen({ ...verify, log: (line) => lines.push(line) });
    expect(same, lines.join('\n')).toBe(true);
    expect(lines.join('\n')).toContain('damaged 1 match(es)');
    expect(fingerprintChanges(before, await fingerprint([raw]))).toEqual([]);
    expect(await exists(o.layout.checkDir)).toBe(false);
  });
});

describe('beforeDate', () => {
  const ref = (date: unknown): MatchRef => ({
    matchId: 1,
    compSeason: 'c',
    lastUpdated: null,
    raw: { match_date: date },
  });
  const inner = (date: unknown, cached: boolean): DataProvider => ({
    id: 'x',
    competitionNames: () => Promise.resolve(null),
    listMatches: () => Promise.resolve([ref(date)]),
    fetchMatch: () => Promise.reject(new Error('downloaded')),
    isCached: () => Promise.resolve(cached),
    loadMatch: () => Promise.reject(new Error('read')),
    flush: () => Promise.reject(new Error('wrote the index')),
  });
  const spec = SCOPE.compSeasons[0]!;

  it('keeps only earlier matches and refuses a missing or malformed date', async () => {
    const list = (date: unknown) => beforeDate(inner(date, true), '2016-01-01').listMatches(spec);
    expect(await list('2015-12-31')).toHaveLength(1);
    expect(await list('2016-01-01')).toHaveLength(0);
    for (const bad of [undefined, '', '31/12/2015', '2015-13-01'])
      await expect(list(bad)).rejects.toThrow(/no usable match_date/);
  });

  it('never downloads, never writes and never reads a later match', async () => {
    const early = beforeDate(inner('2015-12-31', false), '2016-01-01');
    await expect(early.fetchMatch(ref('2015-12-31'))).rejects.toThrow(/not in the raw cache/);
    await early.flush();
    await expect(early.loadMatch(ref('2016-01-01'))).rejects.toThrow(/must not be read/);
  });
});

describe('a build of several leagues', () => {
  const scope = resolveScope('fixture', 'b');
  const league = { expectedMatches: 1, poolSizes: null };
  const { scope: frozenScope, freezeDate, scopeLabel, minPoolSize, similarity } = SETTINGS;
  const shared = {
    scope: frozenScope,
    freezeDate,
    scopeLabel,
    minMinutesLeague: SETTINGS.minMinutesLeague,
    minPoolSize,
    similarity,
  };
  const leagues = (counts: LeagueSettings['leagues']): LeagueSettings => ({
    ...shared,
    leagues: counts,
  });
  const both = leagues({ '9001_1': league, '9002_1': league });

  async function twoLeagues(settings: LeagueSettings, calls: string[][] = []) {
    const base = await tempDir();
    const source = join(base, 'source');
    await cp(fixtureDir('b'), source, { recursive: true });
    for (const competition of ['9001', '9002']) {
      const list = join(source, 'matches', competition, '1.json');
      const matches = await json<Match[]>(list);
      await writeJson(
        list,
        matches.map((m) => ({ ...m, match_date: '2015-12-31' })),
      );
    }
    const raw = join(base, 'raw');
    const from = (dir: string) =>
      new StatsBombOpenProvider({
        transport: new FileTransport(dir),
        rawDir: raw,
        id: 'fixture-b',
      });
    await syncScope(scope, from(source));
    await cp(join(source, 'competitions.json'), join(raw, 'competitions.json'));

    const inner = stubPython(calls);
    const o = await options(raw, { settings, scope, provider: provider(raw) });
    // No roles fit follows the core ones, so the reports are written after the last of them. The stub counts
    // from a database, so it makes the one the build is about to make.
    o.python = async (args) => {
      await inner(args);
      if (args[0] !== 'vaep') return;
      await buildDuckDb({
        parquetDir: o.layout.parquetDir,
        duckdbPath: o.layout.duckdbPath,
        manifest: await readManifest(o.layout.manifestPath),
        playerConfig: defaultPlayerMetricConfig(),
        models: await loadCoreModels(o.layout.exportsDir),
      });
      await writeReports([
        '--exports',
        join(o.layout.exportsDir, 'roles'),
        '--reports',
        join(o.layout.reportsDir, 'roles'),
        '--parquet',
        o.layout.parquetDir,
      ]);
    };
    return o;
  }

  it('fits the four core models, builds once and checks each league', async () => {
    const calls: string[][] = [];
    const o = await twoLeagues(both, calls);
    const stamp = await buildFrozen(o);
    expect(calls.map((c) => c[0])).toEqual(['xg', 'xgot', 'xt', 'vaep']);
    expect(stamp.counts['matches']).toBe(2);
    expect(stamp.modelIds.vaep).toBe('vaep-xgb-00000004');
    expect([stamp.modelIds.shrinkage, stamp.modelIds.similarity, stamp.modelIds.roles]).toEqual([
      'none',
      'none',
      'none',
    ]);
  });

  it('stops on a league with the wrong matches, pools or no counts', async () => {
    const wrongMatches = await twoLeagues(
      leagues({
        '9001_1': { expectedMatches: 2, poolSizes: null },
        '9002_1': { expectedMatches: 0, poolSizes: null },
      }),
    );
    await expect(buildFrozen(wrongMatches)).rejects.toThrow(/9001_1: 1 matches, expected 2/);

    const sizes = { GK: 0, CB: 0, FB: 0, DM_CM: 0, AM_W: 0, ST: 99 };
    const wrongPool = await twoLeagues(
      leagues({ '9001_1': { expectedMatches: 1, poolSizes: sizes }, '9002_1': league }),
    );
    await expect(buildFrozen(wrongPool)).rejects.toThrow(/pool size of 9001_1 ST: \d+ players/);
    expect(await exists(wrongPool.layout.stampPath)).toBe(false);

    const noCounts = await twoLeagues(leagues({ '9001_1': league }));
    await expect(buildFrozen(noCounts)).rejects.toThrow(/no counts for 9002_1/);
  });
});

describe('the path guard', () => {
  it('refuses everything outside data/frozen, links included', async () => {
    const data = await tempDir();
    const { root, buildDir, checkDir } = frozenPaths(data);
    expect(assertInsideFrozen(buildDir, root)).toBe(buildDir);
    expect(assertInsideFrozen(checkDir, root)).toBe(checkDir);
    for (const outside of [root, data, join(data, 'build'), join(root, '..', 'raw')])
      expect(() => assertInsideFrozen(outside, root)).toThrow(/refusing/);
    await mkdir(join(data, 'build'), { recursive: true });
    await mkdir(root, { recursive: true });
    symlinkSync(join(data, 'build'), buildDir, 'junction');
    expect(() => assertInsideFrozen(buildDir, root)).toThrow(/refusing/);
  });

  it('stops a build whose layout points elsewhere before anything is deleted', async () => {
    const o = await options(raw, { settings });
    const normal = o.protectedPaths[0] as string;
    o.layout = { ...frozenLayout(dirname(normal)), checkDir: o.layout.checkDir };
    await expect(buildFrozen(o)).rejects.toThrow(/refusing/);
    expect(await exists(join(normal, 'app.json'))).toBe(true);
  });
});

describe('comparing two builds', () => {
  it('catches a changed, added and removed file', async () => {
    const dir = await tempDir();
    await writeJson(join(dir, 'a.json'), 1);
    await writeJson(join(dir, 'gone.json'), 1);
    const before = await fingerprint([dir]);
    await writeJson(join(dir, 'a.json'), 2);
    await writeJson(join(dir, 'new.json'), 1);
    await rm(join(dir, 'gone.json'));
    const changes = fingerprintChanges(before, await fingerprint([dir])).join('\n');
    expect(changes).toMatch(/changed: .*a\.json/);
    expect(changes).toMatch(/removed: .*gone\.json/);
    expect(changes).toMatch(/added: .*new\.json/);
  });

  it('reports a changed number, and a model id apart from it', async () => {
    const dir = await tempDir();
    const model = (id: string, w: number) => ({ model_id: id, weights: [1, w] });
    await writeJson(join(dir, 'one', 'xg', 'm.json'), model('xg-lr-00000001', 0.5));
    await writeJson(join(dir, 'two', 'xg', 'm.json'), model('xg-lr-00000002', 0.5 + 1e-12));
    const close = await compareExports(join(dir, 'one'), join(dir, 'two'));
    expect(close.differences).toEqual([]);
    expect(close.ids).toHaveLength(1);
    expect(close.largest.gap).toBeGreaterThan(0);

    await writeJson(join(dir, 'two', 'xg', 'm.json'), model('xg-lr-00000001', 0.6));
    const far = await compareExports(join(dir, 'one'), join(dir, 'two'));
    expect(far.differences).toHaveLength(1);
    expect(far.differences[0]).toContain('xg/m.json.weights.1');
  });

  it('keeps counts from compare-db and drops the rows', () => {
    const output = [
      'players: rows 2 -> 2; 0 added, 0 removed, 1 different',
      '  column name: 1 differ',
      '    player_id=7: Someone -> Else',
      '  added, for example: player_id=7',
      'The two files differ.',
    ].join('\n');
    const summary = compareDbSummary(output);
    expect(summary.join('\n')).not.toMatch(/Someone|player_id/);
    expect(databaseDifferences(summary, true)).toHaveLength(2);
  });

  it('lets only the id columns of meta move, and only with a model id', () => {
    const summary = [
      'meta: rows 1 -> 1; 0 added, 0 removed, 1 different',
      '  column data_version: 1 differ',
      '  column xg_model_id: 1 differ',
      'The two files differ.',
    ];
    expect(databaseDifferences(summary, true)).toEqual([]);
    expect(databaseDifferences(summary, false).length).toBeGreaterThan(0);
  });
});
