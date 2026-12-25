/**
 * The frozen build: the normal chain run over matches before the freeze date, with every model refitted on them.
 *
 * Design position: it writes only under data/frozen and reads no fitted value from the committed models, so the
 * normal build cannot change and nothing later than the freeze can leak in through a model. The database is built
 * twice because the priors, the similarity method and the roles are fitted from a database that already carries
 * the other models. frozen.json is deleted first and written last: it exists only for a build that passed.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isByLeague, totalMatches } from '../../config/frozen.ts';
import type { FrozenSettings, LeagueSettings } from '../../config/frozen.ts';
import { specId } from '../../config/scopes.ts';
import type { Scope } from '../../config/scopes.ts';
import { loadAppliedModels, loadCoreModels, loadRolesFrom } from '../apply-models/index.ts';
import { buildDuckDb } from '../build/build.ts';
import type { BuildOptions } from '../build/build.ts';
import { assertInsideFrozen, REPO_ROOT } from '../paths.ts';
import type { FrozenLayout } from '../paths.ts';
import type { DataProvider } from '../providers/data-provider.ts';
import { standardiseScope } from '../standardise/index.ts';
import { syncScope, writeManifest } from '../sync.ts';
import { defaultPlayerMetricConfig } from '../transforms/player/index.ts';
import { PIPELINE_VERSION } from '../version.ts';
import { frozenChecks } from './checks.ts';
import { fingerprint, fingerprintChanges } from './fingerprint.ts';
import { beforeDate } from './provider.ts';
import { CORE_MODELS, readModelIds, readShippedChoices } from './shipped.ts';
import type { ModelIds } from './shipped.ts';

/** Runs `python -m ml <args>` and rejects when it exits with anything but 0. */
export type PythonRunner = (args: string[]) => Promise<void>;

export interface GitState {
  commit: string;
  dirty: boolean;
}

export interface FrozenBuildOptions {
  settings: FrozenSettings | LeagueSettings;
  scope: Scope;
  /** Reads the raw cache; the build wraps it so that it ends at the freeze date. */
  provider: DataProvider;
  layout: FrozenLayout;
  /** data/frozen itself: nothing outside it is deleted or written. */
  frozenRoot: string;
  /** The committed exports, read for their choices and ids only. */
  shippedDir: string;
  /** The normal build and models, which must be the same before and after. */
  protectedPaths: string[];
  python: PythonRunner;
  git?: () => GitState;
  log?: (line: string) => void;
}

export interface FrozenStamp {
  settings: FrozenSettings | LeagueSettings;
  commit: string;
  dirty: boolean;
  pipelineVersion: string;
  dataVersion: string;
  modelIds: ModelIds;
  counts: Record<string, number>;
  steps: { name: string; seconds: number }[];
}

export function gitState(root: string = REPO_ROOT): GitState {
  const git = (...args: string[]): string => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0)
      throw new Error(`git ${args.join(' ')} failed. Run from a git checkout of the repository.`);
    return r.stdout.trim();
  };
  return { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '' };
}

export function mlRunner(root: string = REPO_ROOT): PythonRunner {
  return (args) =>
    new Promise((done, fail) => {
      const child = spawn(process.execPath, [join(root, 'scripts', 'ml.mjs'), ...args], {
        stdio: 'inherit',
        env: { ...process.env, SCOUTLENS_NO_TRACKING: '1' },
      });
      child.on('error', fail);
      child.on('exit', (code) => {
        if (code === 0) done();
        else fail(new Error(`python -m ml ${args[0]} exited with ${code}. Its output is above.`));
      });
    });
}

export async function buildFrozen(options: FrozenBuildOptions): Promise<FrozenStamp> {
  const { settings, layout, frozenRoot, shippedDir, python } = options;
  const log = options.log ?? (() => {});
  const { parquetDir, duckdbPath, manifestPath, buildDir, exportsDir, reportsDir } = layout;
  const steps: FrozenStamp['steps'] = [];
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T> => {
    log(`frozen: ${name}`);
    const started = Date.now();
    try {
      return await run();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(`step "${name}" failed: ${why}`, { cause: error });
    } finally {
      const seconds = Number(((Date.now() - started) / 1000).toFixed(1));
      steps.push({ name, seconds });
      log(`frozen: ${name} took ${seconds}s`);
    }
  };

  // The stamp goes first, so an interrupted run never leaves an old one over new files.
  for (const path of [layout.stampPath, layout.comparisonPath, buildDir, layout.mlDir])
    await rm(assertInsideFrozen(path, frozenRoot), { recursive: true, force: true });
  const before = await step('fingerprint the normal build', () =>
    fingerprint(options.protectedPaths),
  );
  const shipped = await readShippedChoices(shippedDir);

  const byLeague = isByLeague(settings);
  const matchesOf = (compSeason: string): number => {
    if (!byLeague) return settings.expectedMatches;
    const league = settings.leagues[compSeason];
    if (!league) throw new Error(`the settings have no counts for ${compSeason}`);
    return league.expectedMatches;
  };
  const scope: Scope = {
    ...options.scope,
    compSeasons: options.scope.compSeasons.map((c) => ({
      ...c,
      expectedMatches: matchesOf(specId(c)),
    })),
  };
  const expected = totalMatches(settings);
  const provider = beforeDate(options.provider, settings.freezeDate);
  const manifest = await step('sync and standardise', async () => {
    const synced = await syncScope(scope, provider, { log });
    const failed = synced.compSeasons.flatMap((c) => c.failedMatchIds);
    if (failed.length > 0)
      throw new Error(`${failed.length} match(es) are not in the raw cache. Run data:fetch first.`);
    await writeManifest(manifestPath, synced);
    // One thread here too: the block split of the event file decides the order in which the database adds it up.
    const { matches, competitions } = await standardiseScope({
      scope,
      provider,
      parquetDir,
      threads: 1,
      log,
    });
    if (matches !== expected)
      throw new Error(
        `${matches} matches before ${settings.freezeDate}, expected ${expected}. Check the raw cache.`,
      );
    for (const c of competitions)
      if (c.matches_ingested !== c.matches_claimed)
        throw new Error(
          `${c.comp_season}: ${c.matches_ingested} matches, expected ${c.matches_claimed}. Check the raw cache.`,
        );
    return synced;
  });

  const label = settings.scopeLabel;
  const withScope = ['--set', `data.scope=${label}`];
  const out = (model: string): string[] => [
    '--reports',
    join(reportsDir, model),
    '--exports',
    join(exportsDir, model),
  ];
  const fit = (model: string, extra: string[] = []): Promise<void> =>
    step(`fit ${model}`, () =>
      python([model, 'all', '--build', buildDir, ...out(model), ...withScope, ...extra]),
    );

  await fit('xg', ['--no-cache', '--winner', shipped.xgWinner]);
  await fit('xgot');
  await step('fit xt', () =>
    python(['xt', '--parquet', parquetDir, '--scope', label, '--exports', join(exportsDir, 'xt')]),
  );
  // JSON is valid YAML, so a path keeps its backslashes and spaces through --set.
  const grid = JSON.stringify(join(exportsDir, 'xt', 'xt_grid.json'));
  await fit('vaep', ['--set', `data.xt_grid=${grid}`]);

  const playerConfig = {
    ...defaultPlayerMetricConfig(),
    minMinutesLeague: settings.minMinutesLeague,
    minPoolSize: settings.minPoolSize,
  };
  const settingsId = `frozen-${createHash('sha256')
    .update(JSON.stringify(settings))
    .digest('hex')
    .slice(0, 8)}`;
  // No ratings: their weights and split were chosen on the full season, after the freeze date.
  // No age state: ages stay NULL. One thread, because two players who are level can swap percentiles when a sum
  // changes in its last bits, and a rerun must give the same picks.
  const database: BuildOptions = {
    parquetDir,
    duckdbPath,
    manifest,
    playerConfig,
    settingsId,
    threads: 1,
    ratings: false,
    log,
  };
  const buildWithCore = async (): ReturnType<typeof buildDuckDb> =>
    buildDuckDb({ ...database, models: await loadCoreModels(exportsDir) });
  // The other three models are fitted from a database that carries the first four, then it is built again.
  const buildWithAll = async (): ReturnType<typeof buildDuckDb> => {
    await step('build the database to fit from', buildWithCore);

    await fit('shrinkage', ['--metrics', shipped.priorMetrics.join(',')]);
    await fit('similarity', [
      '--ship',
      shipped.similarityMethod,
      '--set',
      `evaluate.min_half_minutes=${settings.similarity.minHalfMinutes}`,
      '--set',
      `evaluate.sensitivity_minutes=${JSON.stringify(settings.similarity.sensitivityMinutes)}`,
    ]);
    await step('fit roles', async () => {
      const folder = assertInsideFrozen(join(exportsDir, 'roles'), frozenRoot);
      await mkdir(folder, { recursive: true });
      await writeFile(
        join(folder, 'labels.json'),
        `${JSON.stringify(shipped.roleCounts, null, 2)}\n`,
      );
      await python([
        'roles',
        '--parquet',
        parquetDir,
        '--scope',
        label,
        ...out('roles'),
        '--no-doc',
      ]);
    });

    return step('build the frozen database', async () =>
      buildDuckDb({
        ...database,
        models: await loadAppliedModels(exportsDir),
        roles: await loadRolesFrom(exportsDir),
      }),
    );
  };
  const built = byLeague
    ? await step('build the frozen database', buildWithCore)
    : await buildWithAll();

  const failures = await step('check', async () => [
    ...(await frozenChecks({ layout, settings, shippedDir })),
    ...fingerprintChanges(before, await fingerprint(options.protectedPaths)),
  ]);
  if (failures.length > 0)
    throw new Error(
      `${failures.length} check(s) failed, so there is no frozen.json:\n  ${failures.join('\n  ')}`,
    );

  const stamp: FrozenStamp = {
    settings,
    ...(options.git ?? gitState)(),
    pipelineVersion: PIPELINE_VERSION,
    dataVersion: built.dataVersion,
    modelIds: await readModelIds(exportsDir, byLeague ? CORE_MODELS : undefined),
    counts: built.counts,
    steps,
  };
  const target = assertInsideFrozen(layout.stampPath, frozenRoot);
  await writeFile(`${target}.tmp`, `${JSON.stringify(stamp, null, 2)}\n`, 'utf8');
  await rename(`${target}.tmp`, target);
  return stamp;
}
