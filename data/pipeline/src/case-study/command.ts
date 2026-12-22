/**
 * `pnpm data:case-study [--check]`: scores the case study against the frozen build and loads the result.
 *
 * Design position: the picks must come from the code as it stands, so the frozen build has to be newer than every
 * file that shapes one of its numbers, and the full-season build has to be what the current code and models would
 * produce. The scorer (data/ml/ml/casestudy) and this folder make no number of either build, so they are left out
 * of the first test. `--check` stops after the scorer, which then prints sizes only and writes nothing.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppliedModels } from '../apply-models/index.ts';
import type { RolesExport } from '../apply-models/roles.ts';
import { dataVersionOf } from '../build/build.ts';
import { openDuck, rows } from '../build/duck.ts';
import type { FrozenStamp, PythonRunner } from '../frozen/build.ts';
import { REPO_ROOT } from '../paths.ts';
import { readManifest } from '../sync.ts';
import { NO_MODEL_ID, PIPELINE_VERSION } from '../version.ts';
import { CASE_STUDY_FILE } from './load.ts';
import type { BuiltFrom, CaseStudyFile, ScoredAgainst } from './load.ts';

/** A change to any of these after the frozen build means its numbers may be out of date. */
const FROZEN_INPUTS = [
  'data/pipeline/src',
  'data/pipeline/config',
  'data/pipeline/sql',
  'data/ml/ml',
  'data/ml/configs',
  'data/ml/exports',
  'packages/shared/src/tunables.ts',
  'packages/shared/src/metrics-catalog.ts',
  ':(exclude)data/ml/ml/casestudy',
  ':(exclude)data/pipeline/src/case-study',
];

/** Whether an input of the frozen build differs from `commit`, committed or not. */
export function changedSince(commit: string, root: string = REPO_ROOT): boolean {
  const r = spawnSync('git', ['diff', '--quiet', commit, '--', ...FROZEN_INPUTS], { cwd: root });
  if (r.status === 0 || r.status === 1) return r.status === 1;
  throw new Error(`git cannot compare with commit ${commit}. Run pnpm data:frozen again.`);
}

export interface CaseStudyRun {
  check: boolean;
  /** data/frozen. */
  frozenDir: string;
  stampPath: string;
  /** The full-season build. */
  buildDir: string;
  duckdbPath: string;
  manifestPath: string;
  models?: AppliedModels;
  roles?: RolesExport;
  python: PythonRunner;
  changedSince: (commit: string) => boolean;
  /** Builds the full-season database again, offline; returns the exit code. */
  rebuild: () => Promise<number>;
  log: (line: string) => void;
}

async function usableStamp(run: CaseStudyRun): Promise<FrozenStamp> {
  if (!existsSync(run.stampPath))
    throw new Error(`there is no finished frozen build. Run pnpm data:frozen first.`);
  const stamp = JSON.parse(await readFile(run.stampPath, 'utf8')) as FrozenStamp;
  if (stamp.dirty)
    throw new Error(
      'the frozen build was made with uncommitted changes. Commit, then run pnpm data:frozen again.',
    );
  if (run.changedSince(stamp.commit))
    throw new Error(
      `pipeline, model or metric code has changed since the frozen build (commit ${stamp.commit.slice(0, 7)}). Run pnpm data:frozen again.`,
    );
  return stamp;
}

async function query<T>(path: string, sql: string): Promise<T[]> {
  const duck = await openDuck(path, true);
  try {
    return await rows<T>(duck.conn, sql);
  } finally {
    duck.close();
  }
}

const loadedId = async (path: string): Promise<string | undefined> =>
  (await query<{ id: string }>(path, 'SELECT case_study_id AS id FROM case_study'))[0]?.id;

/** What the full-season build was made from, once it is known to be current. */
async function builtFrom(run: CaseStudyRun): Promise<BuiltFrom> {
  const stale = new Error(
    'the full-season build is missing or older than the code and models. Run pnpm data:build --offline first.',
  );
  if (!existsSync(run.duckdbPath)) throw stale;
  const [meta] = await query<{ data_version: string; pipeline: string; sha: string }>(
    run.duckdbPath,
    'SELECT data_version, pipeline_version AS pipeline, source_manifest_sha AS sha FROM meta',
  );
  if (!meta || meta.pipeline !== PIPELINE_VERSION) throw stale;
  const expected = await dataVersionOf(
    {
      manifest: await readManifest(run.manifestPath),
      ...(run.models ? { models: run.models } : {}),
      ...(run.roles ? { roles: run.roles } : {}),
    },
    await loadedId(run.duckdbPath),
  );
  if (meta.data_version !== expected) throw stale;
  return {
    pipeline_version: meta.pipeline,
    source_manifest_sha: meta.sha,
    vaep_id: run.models?.vaep.modelId ?? NO_MODEL_ID,
  };
}

export async function runCaseStudy(run: CaseStudyRun): Promise<void> {
  const stamp = await usableStamp(run);
  const against: ScoredAgainst = {
    ...(await builtFrom(run)),
    frozen_commit: stamp.commit,
    frozen_data_version: stamp.dataVersion,
  };
  const score = ['case-study', '--frozen', run.frozenDir, '--build', run.buildDir];
  if (run.check) {
    await run.python([...score, '--check']);
    return;
  }

  const scored = join(run.buildDir, 'case-study.scored.json');
  await run.python([...score, '--out', scored]);
  const results = JSON.parse(await readFile(scored, 'utf8')) as CaseStudyFile;
  const target = join(run.buildDir, CASE_STUDY_FILE);
  await writeFile(
    `${target}.tmp`,
    `${JSON.stringify({ ...results, scored_against: against }, null, 1)}\n`,
    'utf8',
  );
  await rename(`${target}.tmp`, target);
  await rm(scored, { force: true });

  if ((await run.rebuild()) !== 0)
    throw new Error(
      `the build failed; the results are in ${target}. Run pnpm data:build --offline.`,
    );
  if ((await loadedId(run.duckdbPath)) !== results.case_study_id)
    throw new Error(`the build did not load ${target}. Its warning is above.`);
  run.log(`case study ${results.case_study_id} is in ${run.duckdbPath}`);
}
