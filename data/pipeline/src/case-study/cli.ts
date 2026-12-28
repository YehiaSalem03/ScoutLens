/**
 * Case study CLI: `node src/case-study/cli.ts [--check]`.
 *
 * The only option is --check. The scope and the freeze are the frozen build's, and the rules are
 * constants in the scorer, so no option can change a result.
 */
import { FROZEN_SETTINGS } from '../../config/frozen.ts';
import { resolveScope } from '../../config/scopes.ts';
import { loadAppliedModels } from '../apply-models/index.ts';
import { loadRoles } from '../apply-models/roles.ts';
import { parseCliArgs, run as runPipeline } from '../cli.ts';
import { mlRunner } from '../frozen/build.ts';
import { frozenPaths, scopePaths } from '../paths.ts';
import { changedSince, runCaseStudy } from './command.ts';
import { exitWhenDone, isEntryPoint } from '../script.ts';

export async function run(argv: string[]): Promise<void> {
  const args = argv.filter((a) => a !== '--');
  if (args.some((a) => a !== '--check'))
    throw new Error('usage: node src/case-study/cli.ts [--check]');

  const scope = resolveScope(FROZEN_SETTINGS.scope);
  const paths = scopePaths(scope);
  const layout = frozenPaths(paths.dataDir);
  const roles = await loadRoles();
  await runCaseStudy({
    check: args.includes('--check'),
    frozenDir: layout.root,
    stampPath: layout.stampPath,
    buildDir: paths.buildDir,
    duckdbPath: paths.duckdbPath,
    manifestPath: paths.manifestPath,
    models: await loadAppliedModels(),
    ...(roles ? { roles } : {}),
    python: mlRunner(),
    changedSince: (commit) => changedSince(commit),
    rebuild: () => runPipeline(parseCliArgs(['build', '--offline', `--scope=${scope.name}`])),
    log: (line) => console.log(line),
  });
}

if (isEntryPoint(import.meta.url)) exitWhenDone(run(process.argv.slice(2)));
