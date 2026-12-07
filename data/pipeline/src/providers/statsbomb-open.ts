/**
 * StatsBomb Open Data provider: resumable, cached, idempotent.
 *
 * Design position: the raw cache is the source of truth for a rebuild, so a fetch is
 * safe to interrupt and re-run. Files are written atomically (temp file then rename)
 * so a kill mid-download never leaves a truncated JSON that later parses as data.
 * A match is skipped when the cache index already holds the same `last_updated` for
 * it and both files exist: idempotent by match_id + last_updated (PLAN s4 sync row).
 * Everything is decoded as UTF-8 explicitly (trap 3).
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { specId } from '../../config/scopes.ts';
import type { CompSeasonSpec } from '../../config/scopes.ts';
import { CoercionStats, int } from '../coerce.ts';
import { standardiseStatsBomb } from '../standardise/statsbomb.ts';
import type { StdMatchData } from '../standardise/types.ts';
import { TransportError } from '../transport.ts';
import type { Transport } from '../transport.ts';
import type { CompetitionNames, DataProvider, FetchResult, MatchRef } from './data-provider.ts';

type Json = Record<string, unknown>;

export interface StatsBombOpenOptions {
  transport: Transport;
  rawDir: string;
  /** Read only from the cache; never touch the network (used by standardise and build). */
  offline?: boolean;
  stats?: CoercionStats;
  /** Namespace label; the fixture provider overrides it. */
  id?: string;
}

const INDEX_FILE = 'cache-index.json';

/** How often (in fetched matches) the cache index is flushed, bounding the re-fetch after a crash. */
const INDEX_FLUSH_EVERY = 25;

async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, path);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export class StatsBombOpenProvider implements DataProvider {
  readonly id: string;
  private readonly transport: Transport;
  private readonly rawDir: string;
  private readonly offline: boolean;
  private readonly stats: CoercionStats;
  private index: Record<string, string | null> | null = null;
  private dirty = 0;

  constructor(options: StatsBombOpenOptions) {
    this.id = options.id ?? 'statsbomb-open';
    this.transport = options.transport;
    this.rawDir = options.rawDir;
    this.offline = options.offline ?? false;
    this.stats = options.stats ?? new CoercionStats();
  }

  /** Reads a cached-or-fetched JSON file. Online: refresh and cache; offline: cache only. */
  private async getListJson(relPath: string): Promise<unknown> {
    const cachePath = join(this.rawDir, relPath);
    if (this.offline) {
      try {
        return JSON.parse(await readFile(cachePath, 'utf8'));
      } catch {
        throw new Error(`no cached ${relPath} in ${this.rawDir}; run data:fetch first`);
      }
    }
    const text = await this.transport.getText(relPath);
    const parsed: unknown = JSON.parse(text);
    await writeAtomic(cachePath, text);
    return parsed;
  }

  async competitionNames(spec: CompSeasonSpec): Promise<CompetitionNames | null> {
    const rows = await this.getListJson('competitions.json');
    if (!Array.isArray(rows)) return null;
    for (const r of rows as Json[]) {
      if (
        int(r['competition_id']) === spec.competitionId &&
        int(r['season_id']) === spec.seasonId
      ) {
        return {
          competitionName: String(r['competition_name'] ?? spec.label),
          seasonName: String(r['season_name'] ?? ''),
        };
      }
    }
    return null;
  }

  async listMatches(spec: CompSeasonSpec): Promise<MatchRef[]> {
    const rows = await this.getListJson(`matches/${spec.competitionId}/${spec.seasonId}.json`);
    if (!Array.isArray(rows))
      throw new Error(`matches/${spec.competitionId}/${spec.seasonId}.json is not a list`);
    const refs: MatchRef[] = [];
    for (const r of rows as Json[]) {
      const matchId = int(r['match_id']);
      if (matchId === null) continue;
      refs.push({
        matchId,
        compSeason: specId(spec),
        lastUpdated: typeof r['last_updated'] === 'string' ? r['last_updated'] : null,
        raw: r,
      });
    }
    return refs.sort((a, b) => a.matchId - b.matchId);
  }

  private async loadIndex(): Promise<Record<string, string | null>> {
    if (this.index) return this.index;
    try {
      this.index = JSON.parse(await readFile(join(this.rawDir, INDEX_FILE), 'utf8')) as Record<
        string,
        string | null
      >;
    } catch {
      this.index = {};
    }
    return this.index;
  }

  private eventsPath(matchId: number): string {
    return join(this.rawDir, 'events', `${matchId}.json`);
  }
  private lineupsPath(matchId: number): string {
    return join(this.rawDir, 'lineups', `${matchId}.json`);
  }

  async isCached(ref: MatchRef): Promise<boolean> {
    const index = await this.loadIndex();
    const key = String(ref.matchId);
    return (
      key in index &&
      index[key] === ref.lastUpdated &&
      (await exists(this.eventsPath(ref.matchId))) &&
      (await exists(this.lineupsPath(ref.matchId)))
    );
  }

  async fetchMatch(ref: MatchRef): Promise<FetchResult> {
    if (await this.isCached(ref)) return 'cached';
    if (this.offline)
      throw new Error(`match ${ref.matchId} is not cached and the provider is offline`);
    const [events, lineups] = await Promise.all([
      this.transport.getText(`events/${ref.matchId}.json`),
      this.transport.getText(`lineups/${ref.matchId}.json`),
    ]);
    // Parse before writing: a body that is not JSON must not enter the cache.
    JSON.parse(events);
    JSON.parse(lineups);
    await writeAtomic(this.eventsPath(ref.matchId), events);
    await writeAtomic(this.lineupsPath(ref.matchId), lineups);
    const index = await this.loadIndex();
    index[String(ref.matchId)] = ref.lastUpdated;
    if (++this.dirty >= INDEX_FLUSH_EVERY) await this.flush();
    return 'fetched';
  }

  async flush(): Promise<void> {
    if (!this.index) return;
    this.dirty = 0;
    await writeAtomic(join(this.rawDir, INDEX_FILE), JSON.stringify(this.index));
  }

  async loadMatch(ref: MatchRef): Promise<StdMatchData> {
    const [events, lineups] = await Promise.all([
      readFile(this.eventsPath(ref.matchId), 'utf8'),
      readFile(this.lineupsPath(ref.matchId), 'utf8'),
    ]);
    return standardiseStatsBomb(
      {
        match: ref.raw,
        events: JSON.parse(events) as Json[],
        lineups: JSON.parse(lineups) as Json[],
      },
      ref.compSeason,
      this.stats,
    );
  }
}

/** True when an error means "this match does not exist upstream" rather than a transient fault. */
export function isNotFound(err: unknown): boolean {
  return err instanceof TransportError && err.status === 404;
}
