/**
 * `node src/enrich/wikidata-cli.ts [--scope=<name>] [--refresh]`: the `data:enrich-age` command.
 *
 * Design position: it runs on an already built database (`data:build` first) and never
 * on the fixture scope, whose players are synthetic and must not be sent to Wikidata
 * (a synthetic name could match a real footballer and attach a real birth date to it).
 */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isFixtureVariant, resolveScope } from '../../config/scopes.ts';
import { scopePaths } from '../paths.ts';
import { SparqlClient } from './wikidata-client.ts';
import { ageStatePath, reviewCsvPath, runEnrichAge } from './wikidata-enrich.ts';

export interface EnrichArgs {
  scope: string | undefined;
  refresh: boolean;
}

export function parseEnrichArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): EnrichArgs {
  const args: EnrichArgs = { scope: env['DATA_SCOPE'] || undefined, refresh: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === '--') continue;
    if (a === '--refresh') args.refresh = true;
    else if (a.startsWith('--scope')) {
      const eq = a.indexOf('=');
      const v = eq >= 0 ? a.slice(eq + 1) : argv[++i];
      if (v === undefined) throw new Error('--scope needs a value');
      args.scope = v;
    } else throw new Error(`unknown argument ${a}`);
  }
  return args;
}

export async function run(args: EnrichArgs): Promise<number> {
  const scope = resolveScope(args.scope, 'a');
  if (scope.source === 'fixture' || (args.scope && isFixtureVariant(args.scope))) {
    console.error('data:enrich-age does not run on the fixture scope (synthetic players).');
    return 1;
  }
  const paths = scopePaths(scope);
  if (!existsSync(paths.duckdbPath)) {
    console.error(`${paths.duckdbPath} not found: run data:build --scope=${scope.name} first.`);
    return 1;
  }
  console.log(`scope=${scope.name} command=enrich-age`);
  await runEnrichAge({
    duckdbPath: paths.duckdbPath,
    statePath: ageStatePath(paths, scope.name),
    csvPath: reviewCsvPath(paths),
    scopeName: scope.name,
    client: new SparqlClient(),
    refresh: args.refresh,
    log: (line) => console.log(line),
  });
  return 0;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  run(parseEnrichArgs(process.argv.slice(2))).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
