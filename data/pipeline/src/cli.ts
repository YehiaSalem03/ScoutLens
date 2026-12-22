/**
 * Pipeline CLI: `node src/cli.ts <fetch|standardise|build|check> [--scope=<name>]`.
 *
 * Design position: the scope comes from `--scope`, else `DATA_SCOPE`, else the small
 * default (pl1516); a typo is an error, never a silent fallback (config/scopes.ts).
 * `build` runs the whole chain (fetch, standardise, DuckDB) because every step is
 * idempotent and cheap when nothing changed; `--offline` skips the network and works
 * from the raw cache only.
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isFixtureVariant, resolveScope } from '../config/scopes.ts';
import type { FixtureVariant, Scope } from '../config/scopes.ts';
import { loadAppliedModels } from './apply-models/index.ts';
import { loadRoles } from './apply-models/roles.ts';
import { buildDuckDb } from './build/build.ts';
import { runChecks } from './build/check.ts';
import { CASE_STUDY_FILE } from './case-study/load.ts';
import { CoercionStats } from './coerce.ts';
import { ageStatePath } from './enrich/wikidata-enrich.ts';
import { scopePaths, STATSBOMB_BASE_URL } from './paths.ts';
import type { ScopePaths } from './paths.ts';
import type { DataProvider } from './providers/data-provider.ts';
import { StatsBombOpenProvider } from './providers/statsbomb-open.ts';
import { standardiseScope } from './standardise/index.ts';
import { readManifest, syncScope, writeManifest } from './sync.ts';
import { FileTransport, HttpTransport } from './transport.ts';

export type Command = 'fetch' | 'standardise' | 'build' | 'check';

export interface CliArgs {
  command: Command;
  scope: string | undefined;
  fixture: FixtureVariant;
  offline: boolean;
  force: boolean;
  concurrency: number;
}

const COMMANDS: readonly Command[] = ['fetch', 'standardise', 'build', 'check'];

/** Parses argv. A bare `--` is skipped because pnpm may forward it literally. */
export function parseCliArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): CliArgs {
  const args: CliArgs = {
    command: 'build',
    scope: env['DATA_SCOPE'] || undefined,
    fixture: 'a',
    offline: false,
    force: false,
    concurrency: 4,
  };
  let commandSeen = false;
  const variant = env['FIXTURE_VARIANT'];
  if (variant && isFixtureVariant(variant)) args.fixture = variant;
  const valueOf = (flag: string, rest: string[], i: number): [string, number] => {
    const eq = flag.indexOf('=');
    if (eq >= 0) return [flag.slice(eq + 1), i];
    const next = rest[i + 1];
    if (next === undefined) throw new Error(`${flag} needs a value`);
    return [next, i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === '--') continue;
    if (a === '--offline') args.offline = true;
    else if (a === '--force') args.force = true;
    else if (a.startsWith('--scope')) {
      const [v, j] = valueOf(a, argv, i);
      args.scope = v;
      i = j;
    } else if (a.startsWith('--fixture')) {
      const [v, j] = valueOf(a, argv, i);
      if (!isFixtureVariant(v)) throw new Error(`--fixture must be a or b, got "${v}"`);
      args.fixture = v;
      i = j;
    } else if (a.startsWith('--concurrency')) {
      const [v, j] = valueOf(a, argv, i);
      args.concurrency = Math.max(1, Number(v) || 4);
      i = j;
    } else if (!a.startsWith('--') && !commandSeen) {
      if (!COMMANDS.includes(a as Command))
        throw new Error(`unknown command "${a}"; expected ${COMMANDS.join('|')}`);
      args.command = a as Command;
      commandSeen = true;
    } else {
      throw new Error(`unknown argument ${a}`);
    }
  }
  return args;
}

export function createProvider(
  scope: Scope,
  paths: ScopePaths,
  options: { offline: boolean; stats?: CoercionStats },
): DataProvider {
  const transport =
    scope.source === 'fixture' && paths.fixtureDir
      ? new FileTransport(paths.fixtureDir)
      : new HttpTransport(STATSBOMB_BASE_URL, { requestGapMs: 50 });
  return new StatsBombOpenProvider({
    transport,
    rawDir: paths.rawDir,
    offline: options.offline,
    ...(options.stats ? { stats: options.stats } : {}),
    id: scope.source === 'fixture' ? `fixture-${scope.fixtureVariant ?? 'a'}` : 'statsbomb-open',
  });
}

const log = (line: string): void => console.log(line);

/** Returns the process exit code. */
export async function run(args: CliArgs): Promise<number> {
  const scope = resolveScope(args.scope, args.fixture);
  const paths = scopePaths(scope);
  const started = Date.now();
  log(
    `scope=${scope.name} source=${scope.source} (${scope.compSeasons.length} competition-season(s)) command=${args.command}`,
  );

  if (args.command === 'check') {
    const results = await runChecks(paths.duckdbPath);
    for (const r of results) log(`  [${r.status}] ${r.name}: ${r.detail}`);
    return results.some((r) => r.status === 'fail') ? 1 : 0;
  }

  const stats = new CoercionStats();
  const online = !args.offline && args.command !== 'standardise';
  const provider = createProvider(scope, paths, { offline: !online, stats });

  if (args.command === 'fetch' || args.command === 'build') {
    const manifest = await syncScope(scope, provider, { concurrency: args.concurrency, log });
    await writeManifest(paths.manifestPath, manifest);
    const failed = manifest.compSeasons.flatMap((c) => c.failedMatchIds);
    if (failed.length > 0) {
      log(`${failed.length} match(es) failed to fetch; re-run to resume. Stopping.`);
      return 1;
    }
    for (const c of manifest.compSeasons)
      log(`manifest ${c.compSeason}: ${c.retrieved}/${c.claimed} retrieved (${c.listed} listed)`);
    if (args.command === 'fetch') return 0;
  }

  const std = await standardiseScope({
    scope,
    provider,
    parquetDir: paths.parquetDir,
    stats,
    force: args.force,
    log,
  });
  if (args.command === 'standardise') return 0;

  const manifest = await readManifest(paths.manifestPath);
  const result = await buildDuckDb({
    parquetDir: paths.parquetDir,
    duckdbPath: paths.duckdbPath,
    manifest,
    models: await loadAppliedModels(),
    roles: await loadRoles(),
    ...(scope.source === 'fixture'
      ? {}
      : {
          ageState: { path: ageStatePath(paths, scope.name), scopeName: scope.name },
          caseStudy: join(paths.buildDir, CASE_STUDY_FILE),
        }),
    log,
  });
  log(
    `tables: ${Object.entries(result.counts)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ')}`,
  );
  log(
    `done in ${((Date.now() - started) / 1000).toFixed(1)}s (standardise ${std.skipped ? 'skipped' : 'ran'})`,
  );
  return 0;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  run(parseCliArgs(process.argv.slice(2))).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
