/**
 * Fetch step: bring the raw cache up to date and write the run manifest.
 *
 * Design position: the manifest records three numbers per competition-season, never
 * one. CLAIMED is what the scope expects (380 for a league), LISTED is what the source
 * says it has, RETRIEVED is what we actually hold. Reporting only a total would hide
 * Ligue 1 2015/16 being 377 of 380; the gap goes to a caveat on the cards instead of
 * being papered over. A match that fails after retries is recorded and the run
 * continues, so one bad file never costs the other 379.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { specId } from '../config/scopes.ts';
import type { Scope } from '../config/scopes.ts';
import type { DataProvider, MatchRef } from './providers/data-provider.ts';

export interface CompSeasonManifest {
  compSeason: string;
  label: string;
  kind: string;
  claimed: number;
  listed: number;
  retrieved: number;
  fetchedNow: number;
  failedMatchIds: number[];
  matches: { matchId: number; lastUpdated: string | null }[];
}

export interface Manifest {
  scope: string;
  source: string;
  generatedAt: string;
  compSeasons: CompSeasonManifest[];
}

export interface SyncOptions {
  /** Parallel downloads. Kept small: GitHub's raw host throttles aggressive clients. */
  concurrency?: number;
  log?: (line: string) => void;
  now?: () => Date;
}

async function pool<T>(
  items: T[],
  size: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.max(1, size) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

export async function syncScope(
  scope: Scope,
  provider: DataProvider,
  options: SyncOptions = {},
): Promise<Manifest> {
  const log = options.log ?? (() => {});
  const compSeasons: CompSeasonManifest[] = [];
  for (const spec of scope.compSeasons) {
    const refs = await provider.listMatches(spec);
    log(`${specId(spec)} ${spec.label}: ${refs.length} listed, ${spec.expectedMatches} expected`);
    const failed: number[] = [];
    let fetchedNow = 0;
    let done = 0;
    await pool<MatchRef>(refs, options.concurrency ?? 4, async (ref) => {
      try {
        if ((await provider.fetchMatch(ref)) === 'fetched') fetchedNow++;
      } catch (err) {
        failed.push(ref.matchId);
        log(`  match ${ref.matchId} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      done++;
      if (done % 50 === 0) log(`  ${done}/${refs.length}`);
    });
    await provider.flush();
    const retrievedRefs = refs.filter((r) => !failed.includes(r.matchId));
    compSeasons.push({
      compSeason: specId(spec),
      label: spec.label,
      kind: spec.kind,
      claimed: spec.expectedMatches,
      listed: refs.length,
      retrieved: retrievedRefs.length,
      fetchedNow,
      failedMatchIds: failed.sort((a, b) => a - b),
      matches: retrievedRefs.map((r) => ({ matchId: r.matchId, lastUpdated: r.lastUpdated })),
    });
    log(
      `  retrieved ${retrievedRefs.length}/${spec.expectedMatches} (${fetchedNow} downloaded now)`,
    );
  }
  return {
    scope: scope.name,
    source: scope.source,
    generatedAt: (options.now ?? (() => new Date()))().toISOString(),
    compSeasons,
  };
}

export async function writeManifest(path: string, manifest: Manifest): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

export async function readManifest(path: string): Promise<Manifest> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Manifest;
  } catch {
    throw new Error(`no manifest at ${path}; run data:fetch first`);
  }
}

/** The sorted "match_id:last_updated" stamps that identify the source data of a build. */
export function matchStamps(manifest: Manifest): string[] {
  return manifest.compSeasons
    .flatMap((c) => c.matches.map((m) => `${m.matchId}:${m.lastUpdated ?? ''}`))
    .sort();
}

/** Hash of the source stamps (not the run time), so the same data gives the same sha. */
export function sourceManifestSha(manifest: Manifest): string {
  return createHash('sha256').update(matchStamps(manifest).join('\n')).digest('hex');
}
