/**
 * The player type test: the scorer's copies of the types and metrics against the originals, and the steps around the
 * scorer on synthetic data.
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ARCHETYPES } from '../../../../packages/shared/src/archetypes.ts';
import { METRICS_CATALOG } from '../../../../packages/shared/src/metrics-catalog.ts';
import { TUNABLES } from '../../../../packages/shared/src/tunables.ts';
import { shortlistByType } from '../../../../packages/shared/src/type-shortlist.ts';
import type {
  ShortlistPick,
  ShortlistPlayer,
} from '../../../../packages/shared/src/type-shortlist.ts';
import { FROZEN_SETTINGS } from '../../config/frozen.ts';
import { resolveScope, specId } from '../../config/scopes.ts';
import { frozenTestSettings, SEASON_MATCHES, YARDSTICK_SETTINGS } from '../../config/type-test.ts';
import { frozenLayout, REPO_ROOT } from '../paths.ts';
import { StatsBombOpenProvider } from '../providers/statsbomb-open.ts';
import { syncScope } from '../sync.ts';
import { fixtureDir } from '../test-support.ts';
import { FileTransport } from '../transport.ts';
import { parseTypeTestArgs } from './cli.ts';
import {
  countBeforeFreeze,
  recordLeakTest,
  runIllustration,
  runScore,
  smallPools,
  testDataDir,
} from './command.ts';
import type { ScoreRun } from './command.ts';

const temp: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'scoutlens-types-'));
  temp.push(dir);
  return dir;
}
afterAll(async () => {
  for (const dir of temp) await rm(dir, { recursive: true, force: true });
});

const writeJson = async (path: string, value: unknown): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value));
};

/** A JSON block of the scorer: `NAME = """ ... """`. */
async function scorerBlock<T>(name: string): Promise<T> {
  const source = await readFile(
    join(REPO_ROOT, 'data', 'ml', 'ml', 'typetest', 'rules.py'),
    'utf8',
  );
  const body = new RegExp(`${name} = """([\\s\\S]*?)"""`).exec(source)?.[1];
  return JSON.parse(body ?? '') as T;
}

describe("the scorer's copies", () => {
  it('has the types of the app, in order, with their weights and floors', async () => {
    expect(await scorerBlock('TYPES_JSON')).toEqual(
      ARCHETYPES.map((a) => ({
        id: a.id,
        position: a.position,
        weights: a.weights.map((w) => [w.metric_id, w.weight]),
        floors: a.thresholds.map((t) => [t.metric_id, t.min]),
      })),
    );
  });

  it("has the rates, attempt bars and direction of the types' metrics", async () => {
    const used = new Set(
      ARCHETYPES.flatMap((a) => [...a.weights, ...a.thresholds].map((w) => w.metric_id)),
    );
    const metrics = METRICS_CATALOG.filter((m) => used.has(m.id));
    const found = await scorerBlock<{ rates: object; lower_better: string[] }>('METRICS_JSON');
    expect(found.rates).toEqual(
      Object.fromEntries(
        metrics.flatMap((m) =>
          m.rate
            ? [
                [
                  m.id,
                  [
                    m.rate.numerator,
                    m.rate.denominator,
                    TUNABLES.metrics.minRateAttempts.value[m.id],
                  ],
                ],
              ]
            : [],
        ),
      ),
    );
    expect(found.lower_better).toEqual(
      metrics
        .filter((m) => m.polarity === 'lower_better')
        .map((m) => m.id)
        .sort(),
    );
  });

  it('shares its test cases with the rule of the app', async () => {
    const cases = JSON.parse(
      await readFile(join(REPO_ROOT, 'data', 'ml', 'tests', 'type_shortlist_cases.json'), 'utf8'),
    ) as {
      group: string;
      limit: number;
      players: ShortlistPlayer[];
      expected: ShortlistPick[];
    }[];
    expect(cases.length).toBeGreaterThan(0);
    for (const { group, limit, players, expected } of cases) {
      const types = ARCHETYPES.filter((a) => a.position === group);
      expect(shortlistByType(players, types, limit), group).toEqual(expected);
    }
  });
});

describe('the settings', () => {
  it('covers the three leagues, with the thresholds of the Premier League build', () => {
    const ids = resolveScope('types_test_1516').compSeasons.map(specId);
    expect(Object.keys(SEASON_MATCHES).sort()).toEqual([...ids].sort());
    expect(Object.values(YARDSTICK_SETTINGS.leagues).map((l) => l.expectedMatches)).toEqual(
      Object.values(SEASON_MATCHES),
    );
    expect(YARDSTICK_SETTINGS.minMinutesLeague).toBe(FROZEN_SETTINGS.minMinutesLeague);
  });

  it('will not build before the counts are recorded', () => {
    expect(() => frozenTestSettings(null)).toThrow(/not recorded/);
    const sizes = { GK: 20, CB: 20, FB: 20, DM_CM: 20, AM_W: 20, ST: 20 };
    const counts = { '11_27': { expectedMatches: 1, poolSizes: sizes } };
    expect(frozenTestSettings(counts).freezeDate).toBe(FROZEN_SETTINGS.freezeDate);
    expect(frozenTestSettings(counts).leagues).toBe(counts);
  });
});

describe('the data folder', () => {
  it("is its own, and never the app's", async () => {
    const root = await tempDir();
    expect(await testDataDir({}, root)).toBe(join(root, 'data', 'type-test'));
    await expect(testDataDir({ DATA_DIR: join(root, 'data') }, root)).rejects.toThrow(/app's/);
    const other = await tempDir();
    await writeJson(join(other, 'build', 'manifest.json'), { scope: 'pl1516' });
    await expect(testDataDir({ DATA_DIR: other }, root)).rejects.toThrow(/scope "pl1516"/);
    await writeJson(join(other, 'build', 'manifest.json'), { scope: 'types_test_1516' });
    expect(await testDataDir({ DATA_DIR: other }, root)).toBe(other);
  });
});

describe('counting before the freeze', () => {
  it('counts matches and pools per league, without a model, and flags a small pool', async () => {
    const base = await tempDir();
    const source = join(base, 'source');
    await cp(fixtureDir('b'), source, { recursive: true });
    for (const [competition, date] of [
      ['9001', '2015-12-31'],
      ['9002', '2016-01-01'],
    ] as const) {
      const list = join(source, 'matches', competition, '1.json');
      const matches = JSON.parse(await readFile(list, 'utf8')) as object[];
      await writeJson(
        list,
        matches.map((m) => ({ ...m, match_date: date })),
      );
    }
    const raw = join(base, 'raw');
    const scope = resolveScope('fixture', 'b');
    const provider = (dir: string) =>
      new StatsBombOpenProvider({
        transport: new FileTransport(dir),
        rawDir: raw,
        id: 'fixture-b',
      });
    await syncScope(scope, provider(source));
    await cp(join(source, 'competitions.json'), join(raw, 'competitions.json'));

    const root = join(base, 'test-data');
    await mkdir(root, { recursive: true });
    const counts = await countBeforeFreeze({
      scope,
      provider: provider(raw),
      dir: join(root, 'counts'),
      root,
      freezeDate: '2016-01-01',
      minMinutes: 1,
      minPoolSize: 2,
    });
    expect(counts['9001_1']?.expectedMatches).toBe(1);
    expect(counts['9002_1']?.expectedMatches).toBe(0);
    const players = Object.values(counts['9001_1']?.poolSizes ?? {}).reduce((a, b) => a + b, 0);
    expect(players).toBeGreaterThan(0);
    expect(smallPools(counts, 1000)).toHaveLength(10);
    await expect(
      countBeforeFreeze({
        scope,
        provider: provider(raw),
        dir: join(base, 'elsewhere'),
        root,
        freezeDate: '2016-01-01',
        minMinutes: 1,
        minPoolSize: 2,
      }),
    ).rejects.toThrow(/refusing/);
  });
});

describe('scoring', () => {
  async function scoring(more: Partial<ScoreRun> = {}) {
    const data = await tempDir();
    const calls: string[][] = [];
    const run: ScoreRun = {
      check: false,
      frozen: frozenLayout(join(data, 'frozen')),
      full: frozenLayout(join(data, 'full')),
      verifiedPath: join(data, 'leak-test.json'),
      out: join(data, 'type-test.json'),
      python: async (args) => {
        calls.push(args);
      },
      git: () => ({ commit: 'abc1234def', dirty: false }),
      changedSince: () => false,
      ...more,
    };
    const stamp = { commit: 'abc1234def', dirty: false };
    await writeJson(run.frozen.stampPath, stamp);
    await writeJson(run.full.stampPath, stamp);
    return { run, calls };
  }

  it('checks without a leak test, and scores only after it passed on this build', async () => {
    const { run, calls } = await scoring();
    await runScore({ ...run, check: true });
    expect(calls[0]).toContain('--check');
    expect(calls[0]).not.toContain('--out');

    await expect(runScore(run)).rejects.toThrow(/leak test has not passed/);
    await recordLeakTest(run.frozen, run.verifiedPath);
    await runScore(run);
    expect(calls[1]?.slice(0, 2)).toEqual(['type-test', 'score']);
    expect(calls[1]).toContain(run.out);

    await writeJson(run.frozen.stampPath, { commit: 'abc1234def', dirty: false, built: 2 });
    await expect(runScore(run)).rejects.toThrow(/leak test has not passed/);
  });

  it('refuses uncommitted changes, stale builds and missing builds', async () => {
    const dirty = await scoring({ git: () => ({ commit: 'abc1234def', dirty: true }) });
    await recordLeakTest(dirty.run.frozen, dirty.run.verifiedPath);
    await expect(runScore(dirty.run)).rejects.toThrow(/clean commit/);

    const stale = await scoring({ check: true, changedSince: () => true });
    await expect(runScore(stale.run)).rejects.toThrow(/changed since the frozen build/);

    const madeDirty = await scoring({ check: true });
    await writeJson(madeDirty.run.full.stampPath, { commit: 'abc1234def', dirty: true });
    await expect(runScore(madeDirty.run)).rejects.toThrow(/full-season build was made with/);

    const missing = await scoring({ check: true });
    await rm(missing.run.full.stampPath);
    await expect(runScore(missing.run)).rejects.toThrow(/no finished full-season build/);
    expect([dirty, stale, madeDirty, missing].flatMap((s) => s.calls)).toEqual([]);
  });

  it('keeps the Premier League illustration for last', async () => {
    const data = await tempDir();
    const calls: string[][] = [];
    const options = {
      result: join(data, 'type-test.json'),
      appData: data,
      python: async (args: string[]) => {
        calls.push(args);
      },
    };
    await expect(runIllustration(options)).rejects.toThrow(/run last/);
    await writeJson(options.result, {});
    await expect(runIllustration(options)).rejects.toThrow(/data:frozen/);
    await writeJson(join(data, 'frozen', 'frozen.json'), {});
    await runIllustration(options);
    expect(calls[0]?.slice(0, 2)).toEqual(['type-test', 'illustrate']);
  });
});

describe('the command line', () => {
  it('takes one command, and --check for scoring only', () => {
    expect(parseTypeTestArgs(['--', 'score', '--check'])).toEqual({
      command: 'score',
      check: true,
    });
    expect(parseTypeTestArgs(['build'])).toEqual({ command: 'build', check: false });
    for (const bad of [[], ['publish'], ['build', '--check'], ['score', '--force']])
      expect(() => parseTypeTestArgs(bad)).toThrow(/usage/);
  });
});
