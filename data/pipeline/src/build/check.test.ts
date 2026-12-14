import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  compareWithOpenFootball,
  foldTeam,
  loadOpenFootball,
  parseOpenFootball,
} from '../providers/openfootball.ts';
import type { OpenFootballMatch } from '../providers/openfootball.ts';
import { TransportError } from '../transport.ts';
import type { Transport } from '../transport.ts';
import { newDb, q } from '../transforms/player/test-support.ts';
import type { Duck } from './duck.ts';
import { OPENFOOTBALL_CHECK_NAME, checkOpenFootball } from './check.ts';

/** Synthetic results in openfootball's layout and naming ("FC" suffixes on some clubs only). */
const FILE = JSON.stringify({
  name: 'Synthetic League 2099/00',
  matches: [
    {
      round: 'Matchday 1',
      date: '2099-08-10',
      team1: 'Northvale City FC',
      team2: 'Westfield Rovers',
      score: { ht: [0, 0], ft: [2, 1] },
    },
    {
      round: 'Matchday 2',
      date: '2099-08-17',
      team1: 'Westfield Rovers',
      team2: 'Northvale City FC',
      score: { ht: [0, 0], ft: [1, 1] },
    },
    {
      round: 'Matchday 3',
      date: '2099-08-24',
      team1: 'Westfield Rovers',
      team2: 'Northvale City FC',
    },
  ],
});

const stub = (text: string | null): Transport & { calls: number } => ({
  calls: 0,
  getText(): Promise<string> {
    this.calls += 1;
    return text === null
      ? Promise.reject(new TransportError('GET x -> 404', 404, false))
      : Promise.resolve(text);
  },
});

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'scoutlens-openfootball-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('openfootball file', () => {
  it('parses played matches and skips one without a full-time score', () => {
    expect(parseOpenFootball(FILE)).toEqual([
      {
        date: '2099-08-10',
        home: 'Northvale City FC',
        away: 'Westfield Rovers',
        homeGoals: 2,
        awayGoals: 1,
      },
      {
        date: '2099-08-17',
        home: 'Westfield Rovers',
        away: 'Northvale City FC',
        homeGoals: 1,
        awayGoals: 1,
      },
    ]);
    expect(() => parseOpenFootball('{"name":"x"}')).toThrow();
  });

  it('folds club names so "Arsenal FC" equals "Arsenal" and "AFC Bournemouth" equals "Bournemouth"', () => {
    expect(foldTeam('Arsenal FC')).toBe(foldTeam('Arsenal'));
    expect(foldTeam('AFC Bournemouth')).toBe(foldTeam('Bournemouth'));
    expect(foldTeam('Man City')).toBe(foldTeam('Manchester City'));
    expect(foldTeam('Chelsea')).not.toBe(foldTeam('Everton'));
  });

  it('fetches once, caches the raw file, and then reads the cache', async () => {
    const transport = stub(FILE);
    const first = await loadOpenFootball({ cacheDir: join(dir, 'cache'), transport });
    expect(first.matches).toHaveLength(2);
    expect(transport.calls).toBe(1);
    expect(await readFile(join(dir, 'cache', '2015-16.en.1.json'), 'utf8')).toBe(FILE);
    const second = await loadOpenFootball({ cacheDir: join(dir, 'cache'), transport });
    expect(second.matches).toHaveLength(2);
    expect(transport.calls).toBe(1);
  });

  it('never throws: an unreachable or malformed file is a null result with a reason', async () => {
    const missing = await loadOpenFootball({ cacheDir: join(dir, 'none'), transport: stub(null) });
    expect(missing.matches).toBeNull();
    expect(missing.note).toContain('unavailable');
    const bad = await loadOpenFootball({ cacheDir: join(dir, 'bad'), transport: stub('not json') });
    expect(bad.matches).toBeNull();
    expect(bad.note).toContain('unreadable');
  });
});

describe('compareWithOpenFootball', () => {
  const reference: OpenFootballMatch[] = parseOpenFootball(FILE);
  const built = [
    {
      date: '2099-08-10',
      home: 'Northvale City',
      away: 'Westfield Rovers',
      homeScore: 2,
      awayScore: 1,
    },
    {
      date: '2099-08-17',
      home: 'Westfield Rovers',
      away: 'Northvale City',
      homeScore: 1,
      awayScore: 1,
    },
  ];

  it('matches on date plus team aliases and finds no difference in agreeing data', () => {
    const r = compareWithOpenFootball(built, reference, {
      'Northvale City': 4,
      'Westfield Rovers': 1,
    });
    expect(r).toMatchObject({ compared: 2, unmatchedReference: 0 });
    expect(r.scoreMismatches).toEqual([]);
    expect(r.tableMismatches).toEqual([]);
  });

  it('reports a different score, a match missing from the reference and a wrong table', () => {
    const r = compareWithOpenFootball(
      [
        { ...(built[0] as (typeof built)[number]), homeScore: 3 },
        {
          date: '2099-09-01',
          home: 'Northvale City',
          away: 'Westfield Rovers',
          homeScore: 0,
          awayScore: 0,
        },
      ],
      reference,
      { 'Northvale City': 9, Ghost: 1 },
    );
    expect(r.scoreMismatches).toEqual([
      '2099-08-10 Northvale City 3-1 Westfield Rovers (openfootball 2-1)',
    ]);
    expect(r.unmatchedBuilt).toHaveLength(1);
    expect(r.unmatchedReference).toBe(1);
    expect(r.tableMismatches).toEqual([
      'Northvale City 9 (openfootball 4)',
      'Ghost 1 (openfootball missing)',
    ]);
  });
});

describe('checkOpenFootball', () => {
  let duck: Duck;
  beforeAll(async () => {
    duck = await newDb();
    await duck.conn.run(`
      INSERT INTO teams VALUES (1, '2_27', 'Northvale City'), (2, '2_27', 'Westfield Rovers');
      INSERT INTO matches VALUES
        (1, '2_27', '2099-08-10', NULL, 1, 2, 2, 1, NULL, 1),
        (2, '2_27', '2099-08-17', NULL, 2, 1, 1, 1, NULL, 2);
      INSERT INTO team_season (comp_season, team_id, pts) VALUES ('2_27', 1, 4), ('2_27', 2, 1);
    `);
  });
  afterAll(() => duck.close());

  it('passes when scores and points agree', async () => {
    const r = await checkOpenFootball(duck.conn, { matches: parseOpenFootball(FILE), note: '' });
    expect(r).toMatchObject({ name: OPENFOOTBALL_CHECK_NAME, status: 'pass' });
  });

  it('warns, never fails, on a different score, and names the fallback', async () => {
    const changed = parseOpenFootball(FILE.replace('"ft":[2,1]', '"ft":[1,0]'));
    const r = await checkOpenFootball(duck.conn, { matches: changed, note: '' });
    expect(r.status).toBe('warn');
    expect(r.detail).toContain('score 2099-08-10');
    expect(r.detail).toContain('fell back to the built-in final table');
  });

  it('warns when the file is missing', async () => {
    const r = await checkOpenFootball(duck.conn, {
      matches: null,
      note: 'openfootball file unavailable (offline)',
    });
    expect(r.status).toBe('warn');
    expect(r.detail).toContain('unavailable');
    expect(r.detail).toContain('fell back to the built-in final table');
    // The helper is a pure read: it did not touch the database.
    expect(await q(duck, 'SELECT count(*) AS n FROM matches')).toEqual([{ n: '2' }]);
  });
});
