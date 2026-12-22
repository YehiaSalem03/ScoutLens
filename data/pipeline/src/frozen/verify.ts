/**
 * Proves that no match on or after the freeze date reaches the frozen build: it is run again over a copy of the
 * raw cache in which every such match is damaged, and both results are compared.
 *
 * Design position: the later matches get wrong scores and files that cannot be parsed, so a build that read them
 * would either stop or come out different. The copy is made of real files, never links, so damaging it cannot
 * reach the raw cache. It is kept when anything fails and deleted when the two builds match.
 */
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertInsideFrozen, frozenLayout, REPO_ROOT } from '../paths.ts';
import type { DataProvider } from '../providers/data-provider.ts';
import { buildFrozen, gitState } from './build.ts';
import type { FrozenBuildOptions, FrozenStamp } from './build.ts';
import { compareDbSummary, compareExports, databaseDifferences } from './compare.ts';
import { readJson } from './shipped.ts';

export interface DatabaseComparison {
  code: number;
  output: string;
}

export interface FrozenVerifyOptions extends Omit<FrozenBuildOptions, 'provider'> {
  rawDir: string;
  /** A provider over the given raw cache. */
  providerFor: (rawDir: string) => DataProvider;
  compareDb?: (before: string, after: string) => DatabaseComparison;
}

function runCompareDb(before: string, after: string): DatabaseComparison {
  const r = spawnSync(
    process.execPath,
    [join(REPO_ROOT, 'scripts', 'compare-db.mjs'), before, after],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return { code: r.status ?? 2, output: r.stdout ?? '' };
}

/** Copies every file, reading through links, so the copy shares nothing with the source. */
async function copyReal(from: string, to: string): Promise<void> {
  if (!(await stat(from)).isDirectory()) return copyFile(from, to);
  await mkdir(to, { recursive: true });
  for (const name of await readdir(from)) await copyReal(join(from, name), join(to, name));
}

/** Returns how many matches were damaged. */
export async function damageLaterMatches(
  rawDir: string,
  compSeasons: readonly { competitionId: number; seasonId: number }[],
  freezeDate: string,
): Promise<number> {
  let damaged = 0;
  for (const spec of compSeasons) {
    const listPath = join(rawDir, 'matches', `${spec.competitionId}`, `${spec.seasonId}.json`);
    const matches = await readJson<Record<string, unknown>[]>(listPath);
    for (const match of matches) {
      if (String(match['match_date']) < freezeDate) continue;
      match['home_score'] = Number(match['home_score'] ?? 0) + 7;
      match['away_score'] = Number(match['away_score'] ?? 0) + 11;
      for (const folder of ['events', 'lineups'])
        await writeFile(
          join(rawDir, folder, `${String(match['match_id'])}.json`),
          'damaged on purpose: reading this match is a leak',
        );
      damaged += 1;
    }
    await writeFile(listPath, JSON.stringify(matches));
  }
  return damaged;
}

/** True when the second build came out the same as the finished one. */
export async function verifyFrozen(options: FrozenVerifyOptions): Promise<boolean> {
  const { layout, frozenRoot, settings, providerFor, rawDir } = options;
  const log = options.log ?? (() => {});
  const git = options.git ?? gitState;

  let stamp: FrozenStamp;
  try {
    stamp = await readJson<FrozenStamp>(layout.stampPath);
  } catch {
    throw new Error(`no finished frozen build at ${layout.stampPath}. Run data:frozen first.`);
  }
  if (stamp.commit !== git().commit)
    throw new Error(
      `the frozen build was made at commit ${stamp.commit.slice(0, 7)}, not this one. Run data:frozen again.`,
    );

  const checkDir = assertInsideFrozen(layout.checkDir, frozenRoot);
  await rm(checkDir, { recursive: true, force: true });
  const copy = join(checkDir, 'raw');
  log('frozen: copying the raw cache');
  await copyReal(rawDir, copy);
  const damaged = await damageLaterMatches(copy, options.scope.compSeasons, settings.freezeDate);
  log(`frozen: damaged ${damaged} match(es) on or after ${settings.freezeDate}`);

  const again = frozenLayout(join(checkDir, 'out'));
  await buildFrozen({ ...options, layout: again, provider: providerFor(copy) });

  const exports = await compareExports(layout.exportsDir, again.exportsDir);
  const database = (options.compareDb ?? runCompareDb)(layout.duckdbPath, again.duckdbPath);
  const summary = compareDbSummary(database.output);
  for (const line of summary) log(line);
  if (database.code !== 0 && database.code !== 1)
    throw new Error(
      `compare-db could not compare the databases. The second build is in ${checkDir}.`,
    );
  const failures = [
    ...(database.code === 0 ? [] : databaseDifferences(summary, exports.ids.length > 0)),
    ...exports.differences,
  ];
  for (const id of exports.ids) log(`frozen: model id differs (reported apart): ${id}`);
  const { gap, where } = exports.largest;
  log(
    `frozen: largest difference between numbers in the model files: ${gap.toExponential(2)}${gap > 0 ? ` at ${where}` : ''}`,
  );
  if (failures.length > 0) {
    log(`frozen: the two builds differ. The second one is kept in ${checkDir}.`);
    for (const failure of failures) log(`  ${failure}`);
    return false;
  }
  await rm(checkDir, { recursive: true, force: true });
  log('frozen: the two builds match, so no later match reached the frozen build.');
  return true;
}
