import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keyMetricIds } from '../../../../packages/shared/src/metrics-catalog.ts';
import { resolveScope } from '../../config/scopes.ts';
import { buildDuckDb, schemaStatements } from '../build/build.ts';
import { checkCaseStudy } from '../build/check.ts';
import { openDuck, rows } from '../build/duck.ts';
import type { Duck } from '../build/duck.ts';
import { createProvider } from '../cli.ts';
import { CoercionStats } from '../coerce.ts';
import { PIPELINE_ROOT, REPO_ROOT, scopePaths } from '../paths.ts';
import type { ScopePaths } from '../paths.ts';
import { standardiseScope } from '../standardise/index.ts';
import { readManifest, sourceManifestSha, syncScope, writeManifest } from '../sync.ts';
import { PIPELINE_VERSION } from '../version.ts';
import { changedSince, runCaseStudy } from './command.ts';
import type { CaseStudyRun } from './command.ts';
import { CASE_STUDY_FILE, insertCaseStudy, readCaseStudy } from './load.ts';
import { inventedResults, withAdditions } from './test-support.ts';

const BUILT = { pipeline_version: 'p', source_manifest_sha: 's', vaep_id: 'v' };
const SCORED = { ...BUILT, frozen_commit: 'abc', frozen_data_version: 'def' };

/** Several builds in one test take longer than the default under a full run. */
const BUILDS = { timeout: 60_000 };

let dir = '';
let paths: ScopePaths;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'scoutlens-case-'));
  const scope = resolveScope('fixture', 'a');
  paths = scopePaths(scope, dir);
  const provider = createProvider(scope, paths, { offline: false, stats: new CoercionStats() });
  await writeManifest(paths.manifestPath, await syncScope(scope, provider));
  await standardiseScope({ scope, provider, parquetDir: paths.parquetDir });
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function build(caseStudy?: string) {
  const logged: string[] = [];
  const result = await buildDuckDb({
    parquetDir: paths.parquetDir,
    duckdbPath: paths.duckdbPath,
    manifest: await readManifest(paths.manifestPath),
    ...(caseStudy ? { caseStudy } : {}),
    log: (line) => logged.push(line),
  });
  return { ...result, logged };
}

/** A results file as the command writes it, scored against the fixture build. */
async function scoredFile(name: string, vaepId = 'none'): Promise<string> {
  const path = join(dir, name);
  const scored_against = {
    ...SCORED,
    pipeline_version: PIPELINE_VERSION,
    source_manifest_sha: sourceManifestSha(await readManifest(paths.manifestPath)),
    vaep_id: vaepId,
  };
  await writeFile(path, JSON.stringify({ ...inventedResults(), scored_against }));
  return path;
}

async function emptyDb(): Promise<Duck> {
  const duck = await openDuck();
  const schema = await readFile(join(PIPELINE_ROOT, 'sql', 'schema.sql'), 'utf8');
  for (const statement of schemaStatements(schema)) await duck.conn.run(statement);
  return duck;
}

describe('the results file', BUILDS, () => {
  it('is taken when it was scored against this build, ignored when outdated or absent', async () => {
    const path = join(dir, 'read.json');
    await writeFile(path, JSON.stringify({ ...inventedResults(), scored_against: SCORED }));
    const logged: string[] = [];
    const log = (line: string) => void logged.push(line);

    expect((await readCaseStudy(path, BUILT, log))?.case_study_id).toBe('case-0a1b2c3d');
    expect(await readCaseStudy(join(dir, 'absent.json'), BUILT, log)).toBeNull();
    expect(logged).toEqual([]);
    expect(await readCaseStudy(path, { ...BUILT, vaep_id: 'other' }, log)).toBeNull();
    expect(logged).toEqual([expect.stringMatching(/different vaep_id.*stay empty/)]);
  });

  it('is loaded by the build only when it matches, and only then moves data_version', async () => {
    const plain = await build();
    const absent = await build(join(dir, 'absent.json'));
    const outdated = await build(await scoredFile('outdated.json', 'vaep-old'));
    expect(absent.dataVersion).toBe(plain.dataVersion);
    expect(outdated.dataVersion).toBe(plain.dataVersion);
    expect(outdated.counts).toMatchObject({ case_study: 0, case_study_pick: 0 });
    expect(outdated.logged.join('\n')).toMatch(/warning: .*outdated\.json.*vaep_id/);

    const matching = await build(await scoredFile('matching.json'));
    expect(matching.dataVersion).not.toBe(plain.dataVersion);
    expect(matching.counts).toMatchObject({
      case_study: 1,
      case_study_pick: 5,
      case_study_rate: 10,
      case_study_player: 1,
    });
  });
});

describe('the case study tables', () => {
  it('hold no player name, and pass the data check only while picks and rates agree', async () => {
    const duck = await emptyDb();
    try {
      expect(await checkCaseStudy(duck.conn)).toMatchObject({
        status: 'pass',
        detail: 'not loaded',
      });
      await insertCaseStudy(duck.conn, { ...inventedResults(), scored_against: SCORED });
      expect(await checkCaseStudy(duck.conn)).toMatchObject({ status: 'pass' });

      for (const table of ['case_study_pick', 'case_study_player'])
        expect(JSON.stringify(await rows(duck.conn, `SELECT * FROM ${table}`))).not.toContain(
          'Invented',
        );

      await duck.conn.run(`UPDATE case_study_pick SET hit = FALSE WHERE rule = 'scoutlens'`);
      expect(await checkCaseStudy(duck.conn)).toMatchObject({
        status: 'fail',
        detail: 'differences=1',
      });
    } finally {
      duck.close();
    }
  });
});

describe('what was added to the case study later', () => {
  it('loads with the results and is held to the same data check', async () => {
    const duck = await emptyDb();
    try {
      await insertCaseStudy(duck.conn, { ...withAdditions(), scored_against: SCORED });
      expect(await checkCaseStudy(duck.conn)).toMatchObject({ status: 'pass' });
      expect(
        await rows(
          duck.conn,
          `SELECT rule, score, percentile_danger, hit_danger FROM case_study_pick
           WHERE rule = 'combined'`,
        ),
      ).toEqual([{ rule: 'combined', score: null, percentile_danger: 80, hit_danger: true }]);

      await duck.conn.run(`UPDATE case_study_pick SET hit_danger = FALSE WHERE rule = 'combined'`);
      expect(await checkCaseStudy(duck.conn)).toMatchObject({
        status: 'fail',
        detail: 'differences=1',
      });
    } finally {
      duck.close();
    }
  });

  it('is left empty by a results file without it', async () => {
    const duck = await emptyDb();
    try {
      await insertCaseStudy(duck.conn, { ...inventedResults(), scored_against: SCORED });
      expect(
        await rows(
          duck.conn,
          `SELECT count(*)::INTEGER AS picks, count(hit_danger)::INTEGER AS added
           FROM case_study_pick`,
        ),
      ).toEqual([{ picks: 5, added: 0 }]);
      expect(await checkCaseStudy(duck.conn)).toMatchObject({ status: 'pass' });
    } finally {
      duck.close();
    }
  });
});

describe('the command', BUILDS, () => {
  beforeAll(() => build(), BUILDS.timeout);

  async function setup(
    stamp: Record<string, unknown> | null,
    over: Partial<CaseStudyRun> = {},
  ): Promise<{ run: CaseStudyRun; calls: string[][] }> {
    const stampPath = join(dir, 'frozen.json');
    await rm(stampPath, { force: true });
    if (stamp) await writeFile(stampPath, JSON.stringify(stamp));
    const calls: string[][] = [];
    const run: CaseStudyRun = {
      check: false,
      frozenDir: join(dir, 'frozen'),
      stampPath,
      buildDir: paths.buildDir,
      duckdbPath: paths.duckdbPath,
      manifestPath: paths.manifestPath,
      python: async (args) => {
        calls.push(args);
        const out = args[args.indexOf('--out') + 1];
        if (args.includes('--out') && out) await writeFile(out, JSON.stringify(inventedResults()));
      },
      changedSince: () => false,
      rebuild: async () => {
        await build(join(paths.buildDir, CASE_STUDY_FILE));
        return 0;
      },
      log: () => {},
      ...over,
    };
    return { run, calls };
  }
  const STAMP = { commit: 'abc1234def', dirty: false, dataVersion: 'frozen-version' };

  it('refuses without a clean frozen build of the current code, before scoring', async () => {
    for (const [stamp, over, message] of [
      [null, {}, /Run pnpm data:frozen first/],
      [{ ...STAMP, dirty: true }, {}, /uncommitted changes/],
      [STAMP, { changedSince: () => true }, /changed since the frozen build \(commit abc1234\)/],
      [STAMP, { manifestPath: join(dir, 'no.json') }, /./],
      [STAMP, { duckdbPath: join(dir, 'no.duckdb') }, /pnpm data:build --offline/],
    ] as const) {
      const { run, calls } = await setup(stamp, over);
      await expect(runCaseStudy(run)).rejects.toThrow(message);
      expect(calls).toEqual([]);
    }
  });

  it('with --check asks the scorer for sizes only and writes nothing', async () => {
    await rm(join(paths.buildDir, CASE_STUDY_FILE), { force: true });
    const { run, calls } = await setup(STAMP, {
      check: true,
      rebuild: () => Promise.reject(new Error('must not build')),
    });
    await runCaseStudy(run);
    expect(calls).toEqual([
      ['case-study', '--frozen', join(dir, 'frozen'), '--build', paths.buildDir, '--check'],
    ]);
    expect(existsSync(join(paths.buildDir, CASE_STUDY_FILE))).toBe(false);
  });

  it('writes what the results were scored against and builds them in, twice over', async () => {
    await build();
    const { run } = await setup(STAMP);
    await runCaseStudy(run);
    // The second run starts from a build that already holds the results.
    await runCaseStudy(run);
    const written = JSON.parse(await readFile(join(paths.buildDir, CASE_STUDY_FILE), 'utf8')) as {
      scored_against: object;
    };
    expect(written.scored_against).toEqual({
      pipeline_version: PIPELINE_VERSION,
      source_manifest_sha: sourceManifestSha(await readManifest(paths.manifestPath)),
      vaep_id: 'none',
      frozen_commit: STAMP.commit,
      frozen_data_version: STAMP.dataVersion,
    });
    expect(existsSync(join(paths.buildDir, 'case-study.scored.json'))).toBe(false);
  });

  it('counts a change to the frozen inputs, not one to the scorer', async () => {
    const root = join(dir, 'repo');
    const git = (...args: string[]) => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], {
        cwd: root,
        encoding: 'utf8',
      });
      expect(r.status, r.stderr).toBe(0);
      return r.stdout.trim();
    };
    const put = async (file: string, text: string) => {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), text);
    };
    const scorer = 'data/ml/ml/casestudy/score.py';
    const command = 'data/pipeline/src/case-study/command.ts';
    const schema = 'data/pipeline/sql/schema.sql';
    for (const file of [scorer, command, schema]) await put(file, 'one\n');
    git('init', '-q');
    git('add', '.');
    git('commit', '-q', '-m', 'one');
    const commit = git('rev-parse', 'HEAD');

    await put(scorer, 'two\n');
    await put(command, 'two\n');
    expect(changedSince(commit, root)).toBe(false);
    await put(schema, 'two\n');
    expect(changedSince(commit, root)).toBe(true);
    expect(() => changedSince('0'.repeat(40), root)).toThrow(/pnpm data:frozen/);
  });
});

describe("the scorer's key metrics", () => {
  it('are the key metrics of the catalog in every position group', async () => {
    const source = await readFile(
      join(REPO_ROOT, 'data', 'ml', 'ml', 'casestudy', 'rules.py'),
      'utf8',
    );
    const block = /KEY_METRICS: dict\[str, list\[str\]\] = \{([\s\S]*?)\n\}/.exec(source)?.[1];
    const found = [...(block ?? '').matchAll(/"(\w+)": \[([^\]]*)\]/g)];
    expect(found.map((m) => m[1])).toEqual(['GK', 'CB', 'FB', 'DM_CM', 'AM_W', 'ST']);
    for (const [, group, list] of found) {
      const ids = [...(list as string).matchAll(/"(\w+)"/g)].map((m) => m[1]);
      expect(ids.sort(), group).toEqual(
        keyMetricIds(group as Parameters<typeof keyMetricIds>[0]).sort(),
      );
    }
  });
});
