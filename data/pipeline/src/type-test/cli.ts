/**
 * Player type test CLI: `node src/type-test/cli.ts <fetch|counts|build|full|verify|score [--check]|illustrate>`.
 *
 * Design position: the only option is --check. The leagues, the freeze and the rules are fixed
 * (docs/type-test/PROTOCOL.md), so no option can change a result. Everything is written under the test's own data
 * folder (command.ts).
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveScope, specId } from '../../config/scopes.ts';
import {
  BEFORE_FREEZE,
  frozenTestSettings,
  SEASON_MATCHES,
  YARDSTICK_SETTINGS,
} from '../../config/type-test.ts';
import { FROZEN_SETTINGS } from '../../config/frozen.ts';
import { createProvider, parseCliArgs, run as runPipeline } from '../cli.ts';
import { buildFrozen, gitState, mlRunner } from '../frozen/build.ts';
import type { FrozenBuildOptions } from '../frozen/build.ts';
import { verifyFrozen } from '../frozen/verify.ts';
import { frozenLayout, frozenPaths, REPO_ROOT, scopePaths } from '../paths.ts';
import { readManifest } from '../sync.ts';
import {
  assertFreeSpace,
  buildInputsChangedSince,
  countBeforeFreeze,
  recordLeakTest,
  runIllustration,
  runScore,
  smallPools,
  TEST_SCOPE,
  testDataDir,
} from './command.ts';

const COMMANDS = ['fetch', 'counts', 'build', 'full', 'verify', 'score', 'illustrate'] as const;
type Command = (typeof COMMANDS)[number];

export function parseTypeTestArgs(argv: string[]): { command: Command; check: boolean } {
  const [command, ...rest] = argv.filter((a) => a !== '--');
  const check = command === 'score' && rest.length === 1 && rest[0] === '--check';
  if (!COMMANDS.includes(command as Command) || (rest.length > 0 && !check))
    throw new Error(
      `usage: node src/type-test/cli.ts <${COMMANDS.join('|')}> (score also takes --check)`,
    );
  return { command: command as Command, check };
}

const log = (line: string): void => console.log(line);

export async function run(argv: string[]): Promise<number> {
  const { command, check } = parseTypeTestArgs(argv);
  const dataDir = await testDataDir();
  const scope = resolveScope(TEST_SCOPE);
  const paths = scopePaths(scope, dataDir);
  const frozen = frozenPaths(dataDir);
  const full = frozenLayout(join(dataDir, 'full'));
  const ml = join(REPO_ROOT, 'data', 'ml');
  const out = join(dataDir, 'type-test.json');
  const verifiedPath = join(dataDir, 'leak-test.json');
  const providerFor = (rawDir: string) =>
    createProvider(scope, { ...paths, rawDir }, { offline: true });
  const build = (): Omit<FrozenBuildOptions, 'settings' | 'layout' | 'frozenRoot'> => ({
    scope,
    provider: providerFor(paths.rawDir),
    shippedDir: join(ml, 'exports'),
    protectedPaths: [
      join(REPO_ROOT, 'data', 'build'),
      join(ml, 'exports'),
      join(ml, 'reports'),
      join(REPO_ROOT, 'docs', 'roles-validation.md'),
      join(paths.rawDir, 'cache-index.json'),
    ],
    python: mlRunner(),
    log,
  });

  switch (command) {
    case 'fetch': {
      await mkdir(dataDir, { recursive: true });
      await assertFreeSpace(dataDir);
      process.env['DATA_DIR'] = dataDir;
      const code = await runPipeline(parseCliArgs(['fetch', `--scope=${TEST_SCOPE}`]));
      if (code !== 0) return code;
      const { compSeasons } = await readManifest(paths.manifestPath);
      const wrong = compSeasons.filter((c) => c.retrieved !== SEASON_MATCHES[c.compSeason]);
      for (const c of wrong)
        log(`${c.compSeason}: ${c.retrieved} matches, expected ${SEASON_MATCHES[c.compSeason]}`);
      if (wrong.length > 0) return 1;
      // The builds are offline and ask for the competition names, which fetching matches does not cache.
      const online = createProvider(scope, paths, { offline: false });
      for (const spec of scope.compSeasons) await online.competitionNames(spec);
      log(`fetched ${scope.compSeasons.map(specId).join(', ')} into ${paths.rawDir}`);
      return 0;
    }
    case 'counts': {
      const counts = await countBeforeFreeze({
        scope,
        provider: providerFor(paths.rawDir),
        dir: join(dataDir, 'counts'),
        root: dataDir,
        freezeDate: FROZEN_SETTINGS.freezeDate,
        minMinutes: FROZEN_SETTINGS.minMinutesLeague,
        minPoolSize: FROZEN_SETTINGS.minPoolSize,
        log,
      });
      log(`BEFORE_FREEZE for data/pipeline/config/type-test.ts:`);
      log(JSON.stringify(counts, null, 2));
      const small = smallPools(counts, FROZEN_SETTINGS.minPoolSize);
      for (const pool of small) log(`too small, the test stops: ${pool}`);
      if (BEFORE_FREEZE && JSON.stringify(BEFORE_FREEZE) !== JSON.stringify(counts))
        log('these differ from the recorded counts');
      return small.length > 0 ? 1 : 0;
    }
    case 'build': {
      const stamp = await buildFrozen({
        ...build(),
        settings: frozenTestSettings(),
        layout: frozen,
        frozenRoot: frozen.root,
      });
      log(`frozen test build finished: data_version=${stamp.dataVersion} in ${frozen.root}`);
      return 0;
    }
    case 'full': {
      const options = build();
      const stamp = await buildFrozen({
        ...options,
        protectedPaths: [...options.protectedPaths, frozen.root],
        settings: YARDSTICK_SETTINGS,
        layout: full,
        frozenRoot: full.root,
      });
      log(`full-season test build finished: data_version=${stamp.dataVersion} in ${full.root}`);
      return 0;
    }
    case 'verify': {
      const same = await verifyFrozen({
        ...build(),
        settings: frozenTestSettings(),
        layout: frozen,
        frozenRoot: frozen.root,
        rawDir: paths.rawDir,
        providerFor,
      });
      if (same) await recordLeakTest(frozen, verifiedPath);
      return same ? 0 : 1;
    }
    case 'score':
      await runScore({
        check,
        frozen,
        full,
        verifiedPath,
        out,
        python: mlRunner(),
        git: () => gitState(),
        changedSince: (commit) => buildInputsChangedSince(commit),
      });
      return 0;
    case 'illustrate':
      await runIllustration({
        result: out,
        appData: join(REPO_ROOT, 'data'),
        python: mlRunner(),
      });
      return 0;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      // exitCode rather than process.exit: exiting while DuckDB is closing can crash on Windows.
      process.exitCode = 1;
    },
  );
}
