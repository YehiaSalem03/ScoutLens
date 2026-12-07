import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveScope } from '../config/scopes.ts';
import type { Scope } from '../config/scopes.ts';
import { StatsBombOpenProvider } from './providers/statsbomb-open.ts';
import { matchStamps, sourceManifestSha, syncScope } from './sync.ts';
import { fixtureDir } from './test-support.ts';
import { FileTransport, TransportError } from './transport.ts';
import type { Transport } from './transport.ts';

let rawDir = '';
beforeEach(async () => {
  rawDir = await mkdtemp(join(tmpdir(), 'scoutlens-sync-'));
});
afterEach(async () => {
  await rm(rawDir, { recursive: true, force: true });
});

/** Wraps the fixture transport so tests can count reads, fail chosen paths and rewrite last_updated. */
class SpyTransport implements Transport {
  readonly inner = new FileTransport(fixtureDir('a'));
  readonly reads: string[] = [];
  failPaths = new Set<string>();
  bumpMatch: number | null = null;
  async getText(path: string): Promise<string> {
    this.reads.push(path);
    if (this.failPaths.has(path)) throw new TransportError(`GET ${path} -> 500`, 500, true);
    const text = await this.inner.getText(path);
    if (this.bumpMatch !== null && path.startsWith('matches/')) {
      const rows = JSON.parse(text) as { match_id: number; last_updated: string }[];
      for (const r of rows)
        if (r.match_id === this.bumpMatch) r.last_updated = '2099-10-01T00:00:00.000000';
      return JSON.stringify(rows);
    }
    return text;
  }
}

const provider = (t: Transport) => new StatsBombOpenProvider({ transport: t, rawDir });
const scope = resolveScope('fixture', 'a');
const eventReads = (t: SpyTransport) => t.reads.filter((p) => p.startsWith('events/'));

describe('syncScope', () => {
  it('downloads once, then a re-run is a no-op for events and lineups (idempotent)', async () => {
    const t = new SpyTransport();
    const first = await syncScope(scope, provider(t));
    expect(first.compSeasons[0]).toMatchObject({
      claimed: 2,
      listed: 2,
      retrieved: 2,
      fetchedNow: 2,
      failedMatchIds: [],
    });
    expect(eventReads(t)).toHaveLength(2);

    const second = await syncScope(scope, provider(t));
    expect(second.compSeasons[0]).toMatchObject({ retrieved: 2, fetchedNow: 0 });
    expect(eventReads(t)).toHaveLength(2);
  });

  it('re-fetches only the match whose last_updated changed', async () => {
    const t = new SpyTransport();
    await syncScope(scope, provider(t));
    t.bumpMatch = 9000002;
    t.reads.length = 0;
    const again = await syncScope(scope, provider(t));
    expect(again.compSeasons[0]?.fetchedNow).toBe(1);
    expect(t.reads.filter((p) => p.startsWith('events/'))).toEqual(['events/9000002.json']);
  });

  it('resumes after a failure: the failed match is recorded, and the next run fetches only it', async () => {
    const t = new SpyTransport();
    t.failPaths.add('events/9000002.json');
    const partial = await syncScope(scope, provider(t));
    expect(partial.compSeasons[0]).toMatchObject({
      listed: 2,
      retrieved: 1,
      failedMatchIds: [9000002],
    });

    t.failPaths.clear();
    t.reads.length = 0;
    const resumed = await syncScope(scope, provider(t));
    expect(resumed.compSeasons[0]).toMatchObject({
      retrieved: 2,
      fetchedNow: 1,
      failedMatchIds: [],
    });
    expect(eventReads(t)).toEqual(['events/9000002.json']);
  });

  it('records claimed versus listed versus retrieved separately (a competition can claim more than exists)', async () => {
    const claimsThree: Scope = {
      ...scope,
      compSeasons: scope.compSeasons.map((c) => ({ ...c, expectedMatches: 3 })),
    };
    const m = await syncScope(claimsThree, provider(new SpyTransport()));
    expect(m.compSeasons[0]).toMatchObject({ claimed: 3, listed: 2, retrieved: 2 });
  });

  it('leaves no temp files in the cache (atomic writes)', async () => {
    await syncScope(scope, provider(new SpyTransport()));
    const walk = async (dir: string): Promise<string[]> =>
      (await readdir(dir, { withFileTypes: true })).flatMap((e) =>
        e.isDirectory() ? [] : [e.name],
      );
    for (const sub of ['events', 'lineups', '.']) {
      expect((await walk(join(rawDir, sub))).filter((n) => n.endsWith('.tmp'))).toEqual([]);
    }
  });

  it('offline mode reads only the cache and never calls the transport', async () => {
    const t = new SpyTransport();
    await syncScope(scope, provider(t));
    t.reads.length = 0;
    const offline = new StatsBombOpenProvider({ transport: t, rawDir, offline: true });
    const m = await syncScope(scope, offline);
    expect(m.compSeasons[0]?.retrieved).toBe(2);
    expect(t.reads).toEqual([]);
  });
});

describe('source stamps', () => {
  it('the sha depends on match_id + last_updated and not on run time', async () => {
    const a = await syncScope(scope, provider(new SpyTransport()), { now: () => new Date(0) });
    const b = await syncScope(scope, provider(new SpyTransport()), {
      now: () => new Date(86_400_000),
    });
    expect(sourceManifestSha(a)).toBe(sourceManifestSha(b));
    expect(matchStamps(a)).toEqual([
      '9000001:2099-09-01T12:00:00.000000',
      '9000002:2099-09-01T12:00:00.000000',
    ]);
    const t = new SpyTransport();
    t.bumpMatch = 9000001;
    const c = await syncScope(scope, provider(t));
    expect(sourceManifestSha(c)).not.toBe(sourceManifestSha(a));
  });
});
