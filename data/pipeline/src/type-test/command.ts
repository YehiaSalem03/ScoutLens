/**
 * The steps of the player type test that are not a frozen build: where its data lives, counting before the freeze,
 * remembering a passed leak test, and scoring.
 *
 * Design position: the order of the protocol is enforced here rather than trusted. Everything lives in its own data
 * folder, never the app's. A result needs a clean commit, two builds made by the code as it stands and a leak test
 * that passed on the frozen one; `--check` needs the builds only, because it shows no result.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm, statfs, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { PoolSizes } from '../../config/frozen.ts';
import type { Scope } from '../../config/scopes.ts';
import { specId } from '../../config/scopes.ts';
import type { BeforeFreezeCounts } from '../../config/type-test.ts';
import { POSITION_GROUPS } from '../../../../packages/shared/src/metrics-catalog.ts';
import { buildDuckDb } from '../build/build.ts';
import { openDuck, rows } from '../build/duck.ts';
import { beforeDate } from '../frozen/provider.ts';
import type { FrozenStamp, GitState, PythonRunner } from '../frozen/build.ts';
import { assertInsideFrozen, REPO_ROOT } from '../paths.ts';
import type { FrozenLayout } from '../paths.ts';
import type { DataProvider } from '../providers/data-provider.ts';
import { standardiseScope } from '../standardise/index.ts';
import { syncScope } from '../sync.ts';
import { defaultPlayerMetricConfig } from '../transforms/player/index.ts';

export const TEST_SCOPE = 'types_test_1516';
export const MIN_FREE_BYTES = 15 * 1024 ** 3;

/** `DATA_DIR`, else data/type-test. Refuses the app's own data folder, so data/build is never touched. */
export async function testDataDir(
  env: NodeJS.ProcessEnv = process.env,
  root: string = REPO_ROOT,
): Promise<string> {
  const dir = resolve(env['DATA_DIR'] || join(root, 'data', 'type-test'));
  const refuse = (why: string): never => {
    throw new Error(`DATA_DIR ${dir} ${why}. Unset it, or point it at a folder of its own.`);
  };
  if (dir === resolve(root, 'data')) refuse("is the app's data folder");
  const manifest = join(dir, 'build', 'manifest.json');
  if (existsSync(manifest)) {
    const { scope } = JSON.parse(await readFile(manifest, 'utf8')) as { scope?: string };
    if (scope !== TEST_SCOPE) refuse(`holds a build of the scope "${scope}"`);
  }
  return dir;
}

export async function assertFreeSpace(folder: string, needed = MIN_FREE_BYTES): Promise<void> {
  const { bavail, bsize } = await statfs(folder);
  const free = bavail * bsize;
  const gb = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1);
  if (free < needed)
    throw new Error(
      `${gb(free)} GB is free and the download needs ${gb(needed)} GB. Free some space.`,
    );
}

/**
 * Matches before the freeze and pool sizes of each league, from a database built with no model: minutes and position
 * groups need none. Writes only under `root`, and nothing it returns names a player.
 */
export async function countBeforeFreeze(options: {
  scope: Scope;
  provider: DataProvider;
  /** A folder inside `root`, emptied first. */
  dir: string;
  root: string;
  freezeDate: string;
  minMinutes: number;
  minPoolSize: number;
  log?: (line: string) => void;
}): Promise<BeforeFreezeCounts> {
  const { scope, freezeDate, minMinutes, minPoolSize } = options;
  const log = options.log ?? (() => {});
  const dir = assertInsideFrozen(options.dir, options.root);
  await rm(dir, { recursive: true, force: true });
  const provider = beforeDate(options.provider, freezeDate);
  const manifest = await syncScope(scope, provider, { log });
  const failed = manifest.compSeasons.flatMap((c) => c.failedMatchIds);
  if (failed.length > 0)
    throw new Error(`${failed.length} match(es) are not in the raw cache. Run fetch first.`);
  const parquetDir = join(dir, 'parquet');
  const duckdbPath = join(dir, 'scoutlens.duckdb');
  await standardiseScope({ scope, provider, parquetDir, log });
  await buildDuckDb({
    parquetDir,
    duckdbPath,
    manifest,
    playerConfig: {
      ...defaultPlayerMetricConfig(),
      minMinutesLeague: minMinutes,
      minPoolSize,
    },
    log,
  });

  const duck = await openDuck(duckdbPath, true);
  try {
    const matches = await rows<{ c: string; n: number }>(
      duck.conn,
      'SELECT comp_season AS c, count(*)::INTEGER AS n FROM matches GROUP BY 1',
    );
    const pools = await rows<{ c: string; g: string; n: number }>(
      duck.conn,
      `SELECT comp_season AS c, position_group AS g, count(*)::INTEGER AS n
       FROM (SELECT comp_season, player_id, any_value(position_group) AS position_group, sum(minutes) AS minutes
             FROM player_season GROUP BY comp_season, player_id)
       WHERE minutes >= ${minMinutes} AND position_group IS NOT NULL GROUP BY 1, 2`,
    );
    return Object.fromEntries(
      scope.compSeasons.map((spec) => {
        const id = specId(spec);
        const sizes = Object.fromEntries(
          POSITION_GROUPS.map((g) => [g, pools.find((p) => p.c === id && p.g === g)?.n ?? 0]),
        ) as PoolSizes;
        return [id, { expectedMatches: matches.find((m) => m.c === id)?.n ?? 0, poolSizes: sizes }];
      }),
    );
  } finally {
    duck.close();
  }
}

/** The outfield pools under the smallest a percentile may come from. Any one stops the test. */
export function smallPools(counts: BeforeFreezeCounts, minPoolSize: number): string[] {
  return Object.entries(counts).flatMap(([compSeason, { poolSizes }]) =>
    POSITION_GROUPS.filter((g) => g !== 'GK' && poolSizes[g] < minPoolSize).map(
      (g) => `${compSeason} ${g}: ${poolSizes[g]} players`,
    ),
  );
}

/** A change to any of these after a build means its numbers may be out of date. The scorers make none of them. */
const BUILD_INPUTS = [
  'data/pipeline/src',
  'data/pipeline/config',
  'data/pipeline/sql',
  'data/ml/ml',
  'data/ml/configs',
  'data/ml/exports',
  'packages/shared/src/tunables.ts',
  'packages/shared/src/metrics-catalog.ts',
  ':(exclude)data/ml/ml/casestudy',
  ':(exclude)data/ml/ml/typetest',
  ':(exclude)data/pipeline/src/case-study',
  ':(exclude)data/pipeline/src/type-test',
];

export function buildInputsChangedSince(commit: string, root: string = REPO_ROOT): boolean {
  const r = spawnSync('git', ['diff', '--quiet', commit, '--', ...BUILD_INPUTS], { cwd: root });
  if (r.status === 0 || r.status === 1) return r.status === 1;
  throw new Error(`git cannot compare with commit ${commit}. Build again.`);
}

const stampHash = async (layout: FrozenLayout): Promise<string> =>
  createHash('sha256')
    .update(await readFile(layout.stampPath))
    .digest('hex');

/** Ties a passed leak test to the very build it passed on: building again writes another stamp. */
export async function recordLeakTest(frozen: FrozenLayout, verifiedPath: string): Promise<void> {
  await writeFile(verifiedPath, `${JSON.stringify({ stamp: await stampHash(frozen) })}\n`, 'utf8');
}

async function leakTestPassed(frozen: FrozenLayout, verifiedPath: string): Promise<boolean> {
  if (!existsSync(verifiedPath)) return false;
  const { stamp } = JSON.parse(await readFile(verifiedPath, 'utf8')) as { stamp?: string };
  return stamp === (await stampHash(frozen));
}

export interface ScoreRun {
  check: boolean;
  frozen: FrozenLayout;
  /** The full-season build of the same leagues. */
  full: FrozenLayout;
  verifiedPath: string;
  out: string;
  python: PythonRunner;
  git: () => GitState;
  changedSince: (commit: string) => boolean;
}

export async function runScore(run: ScoreRun): Promise<void> {
  for (const [name, layout, command] of [
    ['frozen', run.frozen, 'build'],
    ['full-season', run.full, 'full'],
  ] as const) {
    const again = `Run pnpm data:type-test ${command}.`;
    if (!existsSync(layout.stampPath))
      throw new Error(`there is no finished ${name} build. ${again}`);
    const stamp = JSON.parse(await readFile(layout.stampPath, 'utf8')) as FrozenStamp;
    if (stamp.dirty)
      throw new Error(`the ${name} build was made with uncommitted changes. Commit. ${again}`);
    if (run.changedSince(stamp.commit))
      throw new Error(
        `pipeline, model or metric code has changed since the ${name} build (commit ${stamp.commit.slice(0, 7)}). ${again}`,
      );
  }
  const score = ['type-test', 'score', '--frozen', run.frozen.root, '--full', run.full.root];
  if (run.check) {
    await run.python([...score, '--check']);
    return;
  }
  if (!(await leakTestPassed(run.frozen, run.verifiedPath)))
    throw new Error(
      'the leak test has not passed on this frozen build. Run pnpm data:type-test verify.',
    );
  if (run.git().dirty)
    throw new Error('there are uncommitted changes. A result is scored from a clean commit.');
  await run.python([...score, '--out', run.out]);
}

/** The illustration on the Premier League, whose answer was already known. It runs only after the test itself. */
export async function runIllustration(options: {
  /** Where the test's result was written. */
  result: string;
  /** The app's data folder: its frozen and full-season Premier League builds. */
  appData: string;
  python: PythonRunner;
}): Promise<void> {
  const { result, appData, python } = options;
  if (!existsSync(result))
    throw new Error('the test has no result yet. The illustration is run last.');
  const frozen = join(appData, 'frozen');
  if (!existsSync(join(frozen, 'frozen.json')))
    throw new Error(
      'there is no finished Premier League frozen build. Run pnpm data:frozen first.',
    );
  await python(['type-test', 'illustrate', '--frozen', frozen, '--build', join(appData, 'build')]);
}
