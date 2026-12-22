/**
 * Frozen build CLI: `node src/frozen/cli.ts <build|verify>`.
 *
 * Design position: there are no options. The settings are fixed (config/frozen.ts) and the raw cache must already
 * hold the season, so two runs of the same commit do the same thing.
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FROZEN_SETTINGS } from '../../config/frozen.ts';
import { resolveScope } from '../../config/scopes.ts';
import { createProvider } from '../cli.ts';
import { frozenPaths, REPO_ROOT, scopePaths } from '../paths.ts';
import { buildFrozen, mlRunner } from './build.ts';
import { verifyFrozen } from './verify.ts';

export async function run(argv: string[]): Promise<number> {
  const [command, ...rest] = argv.filter((a) => a !== '--');
  if ((command !== 'build' && command !== 'verify') || rest.length > 0)
    throw new Error('usage: node src/frozen/cli.ts <build|verify>');

  const scope = resolveScope(FROZEN_SETTINGS.scope);
  const paths = scopePaths(scope);
  const layout = frozenPaths(paths.dataDir);
  const ml = join(REPO_ROOT, 'data', 'ml');
  const providerFor = (rawDir: string) =>
    createProvider(scope, { ...paths, rawDir }, { offline: true });
  const options = {
    settings: FROZEN_SETTINGS,
    scope,
    layout,
    frozenRoot: layout.root,
    shippedDir: join(ml, 'exports'),
    protectedPaths: [
      join(paths.dataDir, 'build'),
      join(ml, 'exports'),
      join(ml, 'reports'),
      join(REPO_ROOT, 'docs', 'roles-validation.md'),
      join(paths.rawDir, 'cache-index.json'),
    ],
    python: mlRunner(),
    log: (line: string) => console.log(line),
  };

  if (command === 'verify')
    return (await verifyFrozen({ ...options, rawDir: paths.rawDir, providerFor })) ? 0 : 1;
  const stamp = await buildFrozen({ ...options, provider: providerFor(paths.rawDir) });
  console.log(`frozen build finished: data_version=${stamp.dataVersion} in ${layout.root}`);
  // Reads later matches, so it runs only once the frozen build is finished and stamped.
  await options.python([
    'frozen',
    '--frozen',
    layout.root,
    '--build',
    join(paths.dataDir, 'build'),
    '--freeze',
    FROZEN_SETTINGS.freezeDate,
    '--out',
    layout.comparisonPath,
  ]);
  return 0;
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
