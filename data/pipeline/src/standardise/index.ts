/**
 * Standardise step: cached raw JSON to Parquet.
 *
 * Design position: re-runs are cheap. A state file records which source stamps the
 * Parquet was built from; when they and the standardiser version are unchanged the step
 * is skipped, so `data:build` on an unchanged cache does no work. NULL rates per
 * coerced field are logged: docs/DATA_EXPANSION.md step 4 uses them to spot a new
 * upstream trap when a scope grows.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { specId } from '../../config/scopes.ts';
import type { Scope } from '../../config/scopes.ts';
import type { CoercionStats } from '../coerce.ts';
import type { DataProvider, MatchRef } from '../providers/data-provider.ts';
import { PIPELINE_VERSION } from '../version.ts';
import { ParquetSink } from './write.ts';
import type { CompetitionRow } from './write.ts';

/**
 * Change this when the Parquet tables or columns change, so Parquet written before is rebuilt
 * once without --force. It is not a PIPELINE_VERSION bump on purpose: no published number moves,
 * and a new version would empty the case study, which is tied to it (case-study/load.ts).
 */
const PARQUET_FORMAT = 'shot_player';

export interface StandardiseOptions {
  scope: Scope;
  provider: DataProvider;
  parquetDir: string;
  stats?: CoercionStats;
  force?: boolean;
  /** DuckDB workers for the Parquet files. Absent = all cores, where equal rows may be split into different blocks. */
  threads?: number;
  log?: (line: string) => void;
}

export interface StandardiseResult {
  skipped: boolean;
  matches: number;
  competitions: CompetitionRow[];
}

async function stateOf(parquetDir: string): Promise<{ stamp: string } | null> {
  try {
    return JSON.parse(await readFile(join(parquetDir, '_state.json'), 'utf8')) as { stamp: string };
  } catch {
    return null;
  }
}

export async function standardiseScope(options: StandardiseOptions): Promise<StandardiseResult> {
  const { scope, provider, parquetDir } = options;
  const log = options.log ?? (() => {});
  const perComp: { spec: (typeof scope.compSeasons)[number]; refs: MatchRef[] }[] = [];
  for (const spec of scope.compSeasons) {
    const listed = await provider.listMatches(spec);
    const cached: MatchRef[] = [];
    for (const ref of listed) if (await provider.isCached(ref)) cached.push(ref);
    if (cached.length < listed.length) {
      log(
        `${specId(spec)}: ${listed.length - cached.length} listed matches are not cached and are skipped`,
      );
    }
    perComp.push({ spec, refs: cached });
  }
  const names = new Map<string, { competitionName: string; seasonName: string }>();
  for (const { spec } of perComp) {
    const n = await provider.competitionNames(spec);
    if (n) names.set(specId(spec), n);
  }
  const competitions: CompetitionRow[] = perComp.map(({ spec, refs }) => {
    const n = names.get(specId(spec));
    return {
      comp_season: specId(spec),
      competition_id: spec.competitionId,
      season_id: spec.seasonId,
      name: n?.competitionName ?? spec.label,
      season_name: n?.seasonName ?? '',
      kind: spec.kind,
      matches_claimed: spec.expectedMatches,
      matches_ingested: refs.length,
    };
  });

  const all = perComp.flatMap((c) => c.refs).sort((a, b) => a.matchId - b.matchId);
  const stamp = createHash('sha256')
    .update(
      [
        PIPELINE_VERSION,
        PARQUET_FORMAT,
        scope.name,
        ...all.map((r) => `${r.matchId}:${r.lastUpdated ?? ''}`),
      ].join('\n'),
    )
    .digest('hex');
  if (!options.force && (await stateOf(parquetDir))?.stamp === stamp) {
    log('parquet is up to date; skipping standardise');
    return { skipped: true, matches: all.length, competitions };
  }

  const sink = new ParquetSink(parquetDir, options.threads);
  await sink.begin();
  // Oldest first, so the newest spelling of a player's name wins in the players table.
  const byDate: { ref: MatchRef; date: string }[] = all.map((ref) => ({
    ref,
    date: String(ref.raw['match_date'] ?? ''),
  }));
  byDate.sort((a, b) => a.date.localeCompare(b.date) || a.ref.matchId - b.ref.matchId);
  let n = 0;
  for (const { ref } of byDate) {
    await sink.addMatch(await provider.loadMatch(ref));
    if (++n % 50 === 0) log(`  standardised ${n}/${byDate.length}`);
  }
  await sink.finish(competitions);
  await writeFile(join(parquetDir, '_state.json'), JSON.stringify({ stamp }), 'utf8');
  if (options.stats) {
    for (const r of options.stats.report()) {
      log(`  null rate ${r.field}: ${(r.nullRate * 100).toFixed(1)}% (${r.nulls}/${r.total})`);
    }
  }
  log(`standardised ${n} matches to ${parquetDir}`);
  return { skipped: false, matches: n, competitions };
}
