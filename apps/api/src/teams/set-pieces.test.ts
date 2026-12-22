/**
 * The set-piece read over hand-placed rows in an in-memory database built from the real schema.
 * The synthetic fixture has no shot from a set piece, so these rows are what exercise it.
 */
import { readFileSync } from 'node:fs';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db, SqlValue } from '../data/duckdb.service';
import { readSetPieces } from './set-pieces';
import { teamSetPiecesSchema } from './teams.schemas';

const US = 1;
const THEM = 2;
let instance: DuckDBInstance;
let conn: DuckDBConnection;
let db: Db;

const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const sql = (v: SqlValue) => (typeof v === 'string' ? `'${v}'` : String(v));

async function insert(table: string, row: Record<string, SqlValue>) {
  await conn.run(
    `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(sql).join(', ')})`,
  );
}

/** A shot and the origin the pipeline gave it. */
async function shot(
  n: number,
  team: number,
  player: number,
  origin: string,
  xg: number | null,
  goal = false,
  match = 100,
) {
  await insert('shots', {
    event_id: uuid(n),
    match_id: match,
    team_id: team,
    player_id: player,
    x: 110,
    y: 40,
    minute: n,
    body_part: 'Head',
    is_penalty: origin === 'penalty',
    outcome: goal ? 'Goal' : 'Saved',
    is_goal: goal,
    xg,
  });
  await insert('shot_origin', { event_id: uuid(n), match_id: match, team_id: team, origin });
}

async function taker(player: number, corners: number, freeKicks: number, xg: number | null) {
  await insert('team_set_piece_taker', {
    comp_season: '1_1',
    team_id: US,
    player_id: player,
    corners,
    free_kicks: freeKicks,
    long_throws: 0,
    direct_free_kicks: 0,
    direct_goals: 0,
    shots: 1,
    goals: 0,
    xg,
  });
}

beforeAll(async () => {
  instance = await DuckDBInstance.create(':memory:');
  conn = await instance.connect();
  db = {
    async all<T>(query: string, values?: SqlValue[]) {
      return (await conn.runAndReadAll(query, values)).getRowObjectsJson() as T[];
    },
  };
  const schema = readFileSync(
    new URL('../../../../data/pipeline/sql/schema.sql', import.meta.url),
    'utf8',
  );
  const statements = schema
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .filter((s) => s.trim());
  for (const statement of statements) await conn.run(statement);

  for (let id = 11; id <= 27; id++) {
    await insert('players', {
      player_id: id,
      name: `Player ${id}`,
      nickname: id === 11 ? 'Nick' : null,
    });
  }
  for (const [match, comp] of [
    [100, '1_1'],
    [200, '2_1'],
  ] as const) {
    await insert('matches', { match_id: match, comp_season: comp });
    await insert('team_match', { match_id: match, team_id: US, opp_id: THEM });
    await insert('team_match', { match_id: match, team_id: THEM, opp_id: US });
  }

  await shot(1, US, 11, 'corner', 0.1);
  await shot(2, US, 11, 'free_kick', 0.2, true);
  await shot(3, US, 12, 'long_throw', 0.5);
  // A direct free kick is on the pitch but makes nobody a target.
  await shot(4, US, 13, 'direct_free_kick', 0.9, true);
  // 14 and 15 tie on xG (0.3); 15 shot more often, so he is listed first.
  await shot(5, US, 14, 'corner', 0.3);
  await shot(6, US, 15, 'corner', 0.1);
  await shot(7, US, 15, 'corner', 0.2);
  // 16 and 17 have no xG, so they come after everyone who has; only five are listed.
  await shot(8, US, 16, 'corner', null);
  await shot(9, US, 17, 'corner', null);
  // Neither is a set piece.
  await shot(10, US, 18, 'penalty', 0.79, true);
  await shot(11, US, 18, 'open_play', 0.4);
  await shot(12, THEM, 19, 'corner', 0.05);
  // Another season.
  await shot(13, US, 11, 'corner', 0.99, true, 200);

  // Restarts taken: 21 has 9, 22 to 26 have 5 each, ordered by xG and then id.
  await taker(21, 6, 3, 0.1);
  await taker(22, 5, 0, 0.4);
  await taker(23, 0, 5, 0.8);
  await taker(24, 5, 0, null);
  await taker(25, 2, 3, 0.4);
  await taker(26, 5, 0, 0.2);
});

afterAll(() => {
  conn.closeSync();
  instance.closeSync();
});

describe('readSetPieces', () => {
  it('lists the set-piece shots of each side, for this season only', async () => {
    const out = teamSetPiecesSchema.parse(await readSetPieces(db, US, '1_1'));
    expect(out.shots.for.map((s) => s.minute)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(out.shots.against.map((s) => s.minute)).toEqual([12]);
    expect(out.shots.for[0]).toEqual({
      event_id: uuid(1),
      minute: 1,
      x: 110,
      y: 40,
      xg: 0.1,
      outcome: 'Saved',
      is_goal: false,
      body_part: 'Head',
      player_id: 11,
      player: 'Nick',
      origin: 'corner',
    });
  });

  it('ranks targets by xG, leaving out direct free kicks', async () => {
    const { targets } = await readSetPieces(db, US, '1_1');
    // 12: 0.5. 15: 0.1 + 0.2 (2 shots). 11: 0.1 + 0.2 (2 shots, lower id). 14: 0.3 (1 shot). 16: none.
    expect(targets.map((t) => t.player_id)).toEqual([12, 11, 15, 14, 16]);
    expect(targets[1]).toMatchObject({ name: 'Nick', shots: 2, goals: 1 });
    expect(targets[1]!.xg).toBeCloseTo(0.3, 9);
    expect(targets[4]!.xg).toBeNull();
  });

  it('lists five takers, most restarts first, then by the xG that followed', async () => {
    const { takers } = await readSetPieces(db, US, '1_1');
    expect(takers.map((t) => t.player_id)).toEqual([21, 23, 22, 25, 26]);
    expect(takers[0]).toMatchObject({ name: 'Player 21', corners: 6, free_kicks: 3 });
  });

  it('is empty for a team with no matches in the season', async () => {
    const out = await readSetPieces(db, 99, '1_1');
    expect(out).toMatchObject({ shots: { for: [], against: [] }, targets: [], takers: [] });
  });
});
