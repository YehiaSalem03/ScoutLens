/** Helpers for tests that need the committed synthetic fixtures (data/pipeline/fixtures). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIPELINE_ROOT } from './paths.ts';
import type { RawStatsBombMatch } from './standardise/statsbomb.ts';

export function fixtureDir(variant: 'a' | 'b'): string {
  return join(PIPELINE_ROOT, 'fixtures', `synthetic-${variant}`);
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** The raw StatsBomb-format payload of one synthetic match. */
export function loadRawFixtureMatch(
  variant: 'a' | 'b',
  matchId: number,
  compId = 9001,
  seasonId = 1,
): RawStatsBombMatch {
  const dir = fixtureDir(variant);
  const matches = readJson<Record<string, unknown>[]>(
    join(dir, 'matches', String(compId), `${seasonId}.json`),
  );
  const match = matches.find((m) => m['match_id'] === matchId);
  if (!match) throw new Error(`fixture match ${matchId} not found`);
  return {
    match,
    events: readJson(join(dir, 'events', `${matchId}.json`)),
    lineups: readJson(join(dir, 'lineups', `${matchId}.json`)),
  };
}
