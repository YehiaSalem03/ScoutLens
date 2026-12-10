import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDuck, rows } from '../build/duck.ts';
import { EMPTY_RESPONSE, SYNTHETIC_RESPONSE } from './wikidata.fixtures.ts';
import type { SparqlResponse } from './wikidata.ts';
import {
  applyAges,
  applyReview,
  coverageOf,
  parseCsv,
  planBatches,
  renderReviewCsv,
  runEnrichAge,
  writeState,
} from './wikidata-enrich.ts';
import type { AgeState, QueryClient } from './wikidata-enrich.ts';

let dir = '';
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'scoutlens-wikidata-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A DuckDB with just the tables the step reads/writes, filled with synthetic players. */
async function makeDb(path: string): Promise<void> {
  const duck = await openDuck(path);
  try {
    await duck.conn.run(`
      CREATE TABLE players (player_id INT PRIMARY KEY, name TEXT, nickname TEXT, country TEXT,
        birth_date DATE, birth_date_source TEXT, wikidata_qid TEXT,
        height_cm INT, preferred_foot TEXT, nationality TEXT);
      CREATE TABLE teams (team_id INT, comp_season TEXT, name TEXT);
      CREATE TABLE matches (match_id INT, comp_season TEXT);
      CREATE TABLE player_match (match_id INT, player_id INT, team_id INT);
      INSERT INTO teams VALUES (1, '9_1', 'Northvale City'), (2, '9_1', 'Westfield Rovers'), (3, '9_1', 'Other Town');
      INSERT INTO matches VALUES (100, '9_1'), (101, '9_1');
      INSERT INTO players (player_id, name, nickname, country, birth_date, birth_date_source, wikidata_qid) VALUES
        (11, 'Tomas Brenner', NULL, 'England', NULL, NULL, NULL),
        (12, 'Ivo Marsh', NULL, 'England', NULL, NULL, NULL),
        (13, 'Nobody Atall', NULL, 'England', NULL, NULL, NULL),
        (14, 'Lars Okafor', NULL, 'Nigeria', NULL, NULL, NULL);
      INSERT INTO player_match VALUES (100, 11, 1), (101, 11, 1), (100, 12, 3), (100, 13, 2), (100, 14, 1);
    `);
    await duck.conn.run('CHECKPOINT');
  } finally {
    duck.close();
  }
}

function recordingClient(response: SparqlResponse): QueryClient & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    query: (sparql: string) => {
      queries.push(sparql);
      return Promise.resolve(response);
    },
  };
}

describe('planBatches', () => {
  it('keeps each query near the label budget without splitting a player', () => {
    const players = Array.from({ length: 40 }, (_, i) => ({
      playerId: i,
      name: `Player ${i}`,
      nickname: `Nick ${i}`,
      country: null,
      clubs: [],
    }));
    const batches = planBatches(players);
    expect(batches.flat()).toHaveLength(40);
    for (const b of batches) expect(b.length * 2).toBeLessThanOrEqual(25);
  });
});

describe('review CSV', () => {
  const state: AgeState = {
    version: 1,
    scope: 'pl1516',
    players: {
      '12': {
        name: 'Ivo "Big" Marsh',
        country: 'England',
        clubs: ['Westfield Rovers'],
        status: 'ambiguous',
        reason: '2 candidates match country/club',
        candidates: [
          {
            qid: 'Q9000002',
            label: 'Ivo Marsh',
            birthDates: ['1989-07-01'],
            countries: ['United Kingdom'],
            clubs: ['Southbrook Town F.C.'],
          },
          {
            qid: 'Q9000003',
            label: 'Ivo Marsh',
            birthDates: ['1999-12-30'],
            countries: ['United Kingdom'],
            clubs: ['Westfield Rovers'],
          },
        ],
      },
      '11': {
        name: 'Done',
        country: null,
        clubs: [],
        status: 'matched',
        qid: 'Q1',
        birthDate: '1990-01-01',
        reason: 'x',
        candidates: [],
      },
    },
  };

  it('lists only ambiguous players, with quoting that survives a round trip', () => {
    const csv = renderReviewCsv(state);
    const table = parseCsv(csv);
    expect(table[0]).toEqual([
      'player_id',
      'name',
      'country',
      'clubs',
      'reason',
      'candidates',
      'chosen_qid',
      'chosen_birth_date',
    ]);
    expect(table).toHaveLength(2);
    expect(table[1]?.[1]).toBe('Ivo "Big" Marsh');
    expect(table[1]?.[5]).toContain('Q9000003 born 1999-12-30');
    expect(table[1]?.[6]).toBe('');
  });

  it('applies a pick from the stored candidates, ignores blanks and unlisted QIDs', () => {
    const s = structuredClone(state);
    const filled = (pick: string): string =>
      renderReviewCsv(s).trimEnd().replace(/,,$/, `,${pick},`) + '\n';
    expect(applyReview(s, filled('')).applied).toBe(0);
    expect(s.players['12']?.status).toBe('ambiguous');

    const bad = applyReview(s, filled('Q123'));
    expect(bad.applied).toBe(0);
    expect(bad.rejected[0]).toContain('not one of the listed candidates');
    expect(s.players['12']?.birthDate).toBeUndefined();

    expect(applyReview(s, filled('q9000003')).applied).toBe(1);
    expect(s.players['12']).toMatchObject({
      status: 'reviewed',
      qid: 'Q9000003',
      birthDate: '1999-12-30',
    });
  });

  it('needs a chosen birth date when the picked item carries several', () => {
    const s: AgeState = {
      version: 1,
      scope: 'pl1516',
      players: {
        '7': {
          name: 'Dario Quill',
          country: 'Italy',
          clubs: [],
          status: 'ambiguous',
          reason: 'conflicting',
          candidates: [
            {
              qid: 'Q9000006',
              label: 'Dario Quill',
              birthDates: ['1990-01-01', '1990-01-02'],
              countries: [],
              clubs: [],
            },
          ],
        },
      },
    };
    const csv = (date: string): string =>
      `player_id,chosen_qid,chosen_birth_date
7,Q9000006,${date}
`;
    expect(applyReview(s, csv('')).rejected[0]).toContain('fill chosen_birth_date');
    expect(applyReview(s, csv('1991-01-01')).applied).toBe(0);
    expect(applyReview(s, csv('1990-01-02')).applied).toBe(1);
    expect(s.players['7']).toMatchObject({ status: 'reviewed', birthDate: '1990-01-02' });
  });

  it('counts coverage over all players, treating an undecided player as unknown', () => {
    const cov = coverageOf(state, [11, 12, 99]);
    expect(cov).toMatchObject({
      total: 3,
      matched: 1,
      ambiguous: 1,
      unknown: 1,
      coveragePct: 33.3,
    });
  });
});

describe('runEnrichAge (end to end on a synthetic database)', () => {
  it('writes ages, review CSV and state; leaves unknown as NULL; resumes without re-querying', async () => {
    const duckdbPath = join(dir, 'a.duckdb');
    await makeDb(duckdbPath);
    const statePath = join(dir, 'review', 'state.json');
    const csvPath = join(dir, 'review', 'wikidata-ambiguous.csv');
    const client = recordingClient(SYNTHETIC_RESPONSE);
    const log: string[] = [];

    const cov = await runEnrichAge({
      duckdbPath,
      statePath,
      csvPath,
      scopeName: 'pl1516',
      client,
      log: (l) => log.push(l),
    });
    expect(client.queries).toHaveLength(1);
    expect(cov).toMatchObject({ total: 4, matched: 1, ambiguous: 2, unknown: 1, coveragePct: 25 });
    expect(log.join('\n')).toContain('age coverage: 1/4 = 25%');

    const duck = await openDuck(duckdbPath, true);
    const players = await rows<{
      player_id: number;
      birth_date: string | null;
      birth_date_source: string | null;
      wikidata_qid: string | null;
      height_cm: number | null;
      preferred_foot: string | null;
      nationality: string | null;
    }>(
      duck.conn,
      `SELECT player_id::INTEGER AS player_id, birth_date::VARCHAR AS birth_date, birth_date_source, wikidata_qid,
              height_cm::INTEGER AS height_cm, preferred_foot, nationality FROM players ORDER BY 1`,
    );
    duck.close();
    const none = { height_cm: null, preferred_foot: null, nationality: null };
    const unmatched = { birth_date: null, birth_date_source: null, wikidata_qid: null, ...none };
    // Height, foot and nationality are filled only for the player whose QID matched.
    expect(players).toEqual([
      {
        player_id: 11,
        birth_date: '1991-03-14',
        birth_date_source: 'wikidata',
        wikidata_qid: 'Q9000001',
        height_cm: 185,
        preferred_foot: 'right',
        nationality: 'England',
      },
      { player_id: 12, ...unmatched },
      { player_id: 13, ...unmatched },
      { player_id: 14, ...unmatched },
    ]);

    const csv = parseCsv(await readFile(csvPath, 'utf8'));
    expect(csv.slice(1).map((r) => r[0])).toEqual(['12', '14']);

    // Second run: everything is decided, so no network call is made.
    await runEnrichAge({ duckdbPath, statePath, csvPath, scopeName: 'pl1516', client });
    expect(client.queries).toHaveLength(1);

    // A reviewer picks Q9000003 for player 12; the next run applies it offline.
    const edited = (await readFile(csvPath, 'utf8')).split('\n');
    edited[1] = edited[1]?.replace(/,,$/, ',Q9000003,') ?? '';
    await writeFile(csvPath, edited.join('\n'), 'utf8');
    const after = await runEnrichAge({
      duckdbPath,
      statePath,
      csvPath,
      scopeName: 'pl1516',
      client,
    });
    expect(client.queries).toHaveLength(1);
    expect(after).toMatchObject({ matched: 1, reviewed: 1, ambiguous: 1, coveragePct: 50 });

    const again = await openDuck(duckdbPath, true);
    const picked = await rows<{ birth_date: string }>(
      again.conn,
      'SELECT birth_date::VARCHAR AS birth_date FROM players WHERE player_id = 12',
    );
    again.close();
    expect(picked[0]?.birth_date).toBe('1999-12-30');
  });

  it('looks up the profile once for a decided player written before profiles existed, and is idempotent', async () => {
    const duckdbPath = join(dir, 'legacy.duckdb');
    await makeDb(duckdbPath);
    const statePath = join(dir, 'review', 'legacy-state.json');
    const csvPath = join(dir, 'review', 'legacy.csv');
    const client = recordingClient(SYNTHETIC_RESPONSE);
    // A state file from before the profile existed: matched, but no `profile` key.
    await writeState(statePath, {
      version: 1,
      scope: 'pl1516',
      players: {
        '11': {
          name: 'Tomas Brenner',
          country: 'England',
          clubs: ['Northvale City'],
          status: 'matched',
          qid: 'Q9000001',
          birthDate: '1991-03-14',
          reason: 'name + country + club',
          candidates: [],
        },
      },
    });
    const run = () =>
      runEnrichAge({ duckdbPath, statePath, csvPath, scopeName: 'pl1516', client });
    await run();
    const queriesAfterFirst = client.queries.length;
    expect(queriesAfterFirst).toBe(1);
    const read = async () => {
      const duck = await openDuck(duckdbPath, true);
      try {
        return await rows<Record<string, unknown>>(
          duck.conn,
          'SELECT height_cm::INTEGER AS h, preferred_foot AS f, nationality AS n FROM players WHERE player_id = 11',
        );
      } finally {
        duck.close();
      }
    };
    const first = await read();
    expect(first).toEqual([{ h: 185, f: 'right', n: 'England' }]);
    await run();
    expect(client.queries).toHaveLength(queriesAfterFirst);
    expect(await read()).toEqual(first);
  });

  it('applyAges ignores entries that are not a clean decision or have unsafe shapes', async () => {
    const duck = await openDuck();
    try {
      await duck.conn.run(
        `CREATE TABLE players (player_id INT, name TEXT, nickname TEXT, country TEXT, birth_date DATE, birth_date_source TEXT, wikidata_qid TEXT,
        height_cm INT, preferred_foot TEXT, nationality TEXT);
         INSERT INTO players (player_id, name, nickname, country, birth_date, birth_date_source, wikidata_qid) VALUES (1, 'A', NULL, NULL, NULL, NULL, NULL), (2, 'B', NULL, NULL, NULL, NULL, NULL)`,
      );
      const base = { name: 'x', country: null, clubs: [], reason: '', candidates: [] };
      const n = await applyAges(duck.conn, {
        version: 1,
        scope: 's',
        players: {
          '1': { ...base, status: 'matched', qid: 'Q5', birthDate: '2000-02-29' },
          '2': {
            ...base,
            status: 'matched',
            qid: "Q5'); DROP TABLE players;--",
            birthDate: '2000-01-01',
          },
          '3': { ...base, status: 'unknown' },
        },
      });
      expect(n).toBe(1);
      const r = await rows<{ n: string }>(
        duck.conn,
        'SELECT count(*)::VARCHAR AS n FROM players WHERE birth_date IS NOT NULL',
      );
      expect(r[0]?.n).toBe('1');
    } finally {
      duck.close();
    }
  });

  it('records an empty answer as unknown for every player', async () => {
    const duckdbPath = join(dir, 'b.duckdb');
    await makeDb(duckdbPath);
    const cov = await runEnrichAge({
      duckdbPath,
      statePath: join(dir, 'b-state.json'),
      csvPath: join(dir, 'b.csv'),
      scopeName: 'pl1516',
      client: recordingClient(EMPTY_RESPONSE),
    });
    expect(cov).toMatchObject({ unknown: 4, matched: 0, coveragePct: 0 });
  });
});
