/**
 * Test helpers: an in-memory DuckDB with the real schema and tiny hand-built tables.
 * Hand-placed events (not the generated fixtures) so every expected number below can be
 * checked with a pencil.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaStatements } from '../../build/build.ts';
import { openDuck, rows } from '../../build/duck.ts';
import type { Duck } from '../../build/duck.ts';

const SCHEMA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'sql', 'schema.sql');

export async function newDb(): Promise<Duck> {
  const duck = await openDuck();
  for (const s of schemaStatements(await readFile(SCHEMA, 'utf8'))) await duck.conn.run(s);
  return duck;
}

export function uuid(n: number): string {
  return `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
}

const num = (v: number | null | undefined): string =>
  v === undefined || v === null ? 'NULL' : String(v);
const str = (v: string | null | undefined): string =>
  v === undefined || v === null ? 'NULL' : `'${v}'`;
const bool = (v: boolean | null | undefined): string =>
  v === undefined || v === null ? 'NULL' : v ? 'TRUE' : 'FALSE';

export interface Ev {
  id: number;
  /** NULL for events that belong to no player (Half End, Own Goal For). */
  player: number | null;
  type: string;
  outcome?: string | null;
  x?: number | null;
  y?: number | null;
  endX?: number | null;
  endY?: number | null;
  match?: number;
  team?: number;
  possession?: number;
  pattern?: string | null;
  xt?: number | null;
  underPressure?: boolean;
  /** Duel subtype ('Tackle' or 'Aerial Lost'); NULL when absent. */
  duelType?: string | null;
  /** The won side of an aerial duel; NULL when absent. */
  aerialWon?: boolean | null;
  /** StatsBomb's counterpress flag; FALSE when absent. */
  counterpress?: boolean;
  /** Pass subtype ('Corner', 'Free Kick', ...); NULL when absent, which is open play. */
  passType?: string | null;
  /** StatsBomb's pass flags; NULL when absent. */
  cross?: boolean | null;
  cutBack?: boolean | null;
  switchPlay?: boolean | null;
  /** Match clock, for the game-state tests. Period 2 starts at 45:00. */
  period?: number;
  minute?: number;
  second?: number;
  tMs?: number;
}

let idx = 0;
export async function addEvents(duck: Duck, events: Ev[]): Promise<void> {
  const values = events.map((e) => {
    idx += 1;
    return `('${uuid(e.id)}', ${e.match ?? 1}, ${idx}, ${e.period ?? 1}, ${e.minute ?? 0}, ${e.second ?? 0}, ${e.tMs ?? idx * 1000}, ${e.team ?? 10}, ${e.player},
      ${e.possession ?? idx}, ${str(e.pattern)}, '${e.type}', ${str(e.outcome)}, ${num(e.x)}, ${num(e.y)},
      ${num(e.endX)}, ${num(e.endY)}, NULL, ${e.underPressure ? 'TRUE' : 'FALSE'}, NULL, ${num(e.xt)}, NULL,
      ${str(e.passType)}, NULL, NULL, ${bool(e.cross)}, ${bool(e.cutBack)}, ${bool(e.switchPlay)}, NULL, ${str(e.duelType)}, NULL, ${bool(e.aerialWon)},
      ${e.counterpress ? 'TRUE' : 'FALSE'}, ${e.team ?? 10})`;
  });
  if (values.length === 0) return;
  await duck.conn.run(`INSERT INTO events VALUES ${values.join(',\n')}`);
}

export interface Shot {
  id: number;
  player: number;
  goal?: boolean;
  penalty?: boolean;
  xg: number | null;
  /** Post-shot xG, set on on-target shots only. */
  xgot?: number | null;
  /** The defending goalkeeper's player id (shots.gk_id). */
  gk?: number | null;
  keyPass?: number | null;
  match?: number;
  team?: number;
  /** Match clock [minute, second]: also inserts the Shot event row the game-state join reads. */
  clock?: [number, number];
}

export async function addShots(duck: Duck, shots: Shot[]): Promise<void> {
  const timed = shots.filter((s) => s.clock);
  if (timed.length > 0)
    await addEvents(
      duck,
      timed.map((s) => ({
        id: s.id,
        player: s.player,
        type: 'Shot',
        x: 100,
        y: 40,
        match: s.match,
        team: s.team,
        period: (s.clock?.[0] ?? 0) >= 45 ? 2 : 1,
        minute: s.clock?.[0],
        second: s.clock?.[1],
      })),
    );
  const values = shots.map(
    (s) =>
      `('${uuid(s.id)}', ${s.match ?? 1}, ${s.team ?? 10}, ${s.player}, 100, 40, 10, NULL, NULL, NULL, NULL, FALSE, FALSE,
      NULL, NULL, NULL, ${s.penalty ? 'TRUE' : 'FALSE'}, '${s.goal ? 'Goal' : 'Saved'}',
      ${s.goal ? 'TRUE' : 'FALSE'}, ${num(s.xg)}, NULL, ${s.keyPass ? `'${uuid(s.keyPass)}'` : 'NULL'}, NULL, NULL, FALSE, FALSE, FALSE, ${s.gk ?? 'NULL'}, ${num(s.xgot ?? null)}, NULL)`,
  );
  if (values.length === 0) return;
  await duck.conn.run(`INSERT INTO shots VALUES ${values.join(',\n')}`);
}

export interface Fixture {
  kind?: 'league' | 'tournament';
  matches: { id: number; date: string }[];
  /** player, match, team, minutes, spells [position_group, minutes] */
  appearances: {
    player: number;
    match: number;
    team?: number;
    minutes: number | null;
    spells?: [string, number][];
    birth?: string | null;
    /** Defaults to true; false for a substitute. */
    started?: boolean;
  }[];
}

/** One competition-season '1_1', teams 10 and 20, the given matches and lineups. */
export async function addCompetition(duck: Duck, f: Fixture): Promise<void> {
  const c = duck.conn;
  await c.run(
    `INSERT INTO competitions VALUES ('1_1', 1, 1, 'Test League', '2020', '${f.kind ?? 'league'}', ${f.matches.length}, ${f.matches.length})`,
  );
  await c.run(`INSERT INTO teams VALUES (10, '1_1', 'Ten'), (20, '1_1', 'Twenty')`);
  for (const m of f.matches)
    await c.run(
      `INSERT INTO matches VALUES (${m.id}, '1_1', '${m.date}', NULL, 10, 20, 0, 0, NULL, NULL)`,
    );
  const seen = new Set<number>();
  for (const a of f.appearances) {
    if (!seen.has(a.player)) {
      seen.add(a.player);
      await c.run(
        `INSERT INTO players VALUES (${a.player}, 'P${a.player}', NULL, NULL, ${str(a.birth ?? null)}, NULL, NULL, NULL, NULL, NULL)`,
      );
    }
    const team = a.team ?? 10;
    const groups = a.spells?.map(([g]) => g);
    await c.run(
      `INSERT INTO player_match (match_id, player_id, team_id, minutes, started, position_group) VALUES (${a.match}, ${a.player}, ${team}, ${num(a.minutes)}, ${a.started === false ? 'FALSE' : 'TRUE'}, ${str(groups?.[0])})`,
    );
    for (const [g, mins] of a.spells ?? [])
      await c.run(
        `INSERT INTO player_match_position VALUES (${a.match}, ${a.player}, ${team}, '${g}', '${g}', ${mins})`,
      );
  }
}

export async function q<T = Record<string, unknown>>(duck: Duck, sql: string): Promise<T[]> {
  return rows<T>(duck.conn, sql);
}
