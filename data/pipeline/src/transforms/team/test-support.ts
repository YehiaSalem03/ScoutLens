/**
 * Test helpers: an in-memory DuckDB with the real schema and hand-placed team events.
 * Match 1: team 10 at home to team 20, in competition-season '1_1'. Every expected number
 * in the tests is countable on paper.
 */
import { newDb, uuid } from '../player/test-support.ts';
import type { Duck } from '../../build/duck.ts';

export { newDb, uuid };

const num = (v: number | null | undefined): string =>
  v === undefined || v === null ? 'NULL' : String(v);
const str = (v: string | null | undefined): string =>
  v === undefined || v === null ? 'NULL' : `'${v}'`;

export interface TeamEv {
  team: number;
  type: string;
  outcome?: string | null;
  x?: number | null;
  y?: number | null;
  endX?: number | null;
  endY?: number | null;
  pattern?: string | null;
  xt?: number | null;
  match?: number;
  period?: number;
  /** StatsBomb possession number; each event gets its own when absent. */
  possession?: number;
  /** The team in possession; the acting team when absent. */
  possessionTeam?: number;
  /** Time on the match clock in milliseconds; events are a second apart when absent. */
  tMs?: number;
  player?: number;
  /** Pass subtype ('Corner', 'Free Kick', 'Throw-in'); NULL when absent, which is open play. */
  passType?: string | null;
}

let nextId = 1000;
let idx = 0;

export async function addTeamEvents(duck: Duck, events: TeamEv[]): Promise<string[]> {
  const ids: string[] = [];
  const values = events.map((e) => {
    nextId += 1;
    idx += 1;
    const id = uuid(nextId);
    ids.push(id);
    return `('${id}', ${e.match ?? 1}, ${idx}, ${e.period ?? 1}, 0, 0, ${e.tMs ?? idx * 1000}, ${e.team}, ${e.player ?? 1}, ${e.possession ?? idx},
      ${str(e.pattern ?? 'Regular Play')}, '${e.type}', ${str(e.outcome)}, ${num(e.x)}, ${num(e.y)},
      ${num(e.endX)}, ${num(e.endY)}, NULL, FALSE, NULL, ${num(e.xt)}, NULL,
      ${str(e.passType)}, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, FALSE, ${e.possessionTeam ?? e.team})`;
  });
  if (values.length > 0) await duck.conn.run(`INSERT INTO events VALUES ${values.join(',\n')}`);
  return ids;
}

export interface TeamShot {
  team: number;
  xg: number | null;
  goal?: boolean;
  penalty?: boolean;
  match?: number;
  period?: number;
  possession?: number;
  tMs?: number;
  player?: number;
  /** StatsBomb shot type ('Open Play', 'Free Kick', 'Corner', 'Penalty'); NULL when absent. */
  shotType?: string;
}

/** A shot is an event plus a shots row; xg may be null (model not applied). Returns the event ids. */
export async function addTeamShots(duck: Duck, shots: TeamShot[]): Promise<string[]> {
  const ids = await addTeamEvents(
    duck,
    shots.map((s) => ({
      team: s.team,
      type: 'Shot',
      x: 100,
      y: 40,
      match: s.match,
      period: s.period,
      possession: s.possession,
      tMs: s.tMs,
      player: s.player,
    })),
  );
  const values = shots.map(
    (s, i) =>
      `('${ids[i]}', ${s.match ?? 1}, ${s.team}, ${s.player ?? 1}, 100, 40, 10, NULL, NULL, ${str(s.shotType)}, NULL, FALSE, FALSE,
      NULL, NULL, NULL, ${s.penalty ? 'TRUE' : 'FALSE'}, '${s.goal ? 'Goal' : 'Saved'}',
      ${s.goal ? 'TRUE' : 'FALSE'}, ${num(s.xg)}, NULL, NULL, NULL, NULL, FALSE, FALSE, FALSE, NULL, NULL, NULL)`,
  );
  if (values.length > 0) await duck.conn.run(`INSERT INTO shots VALUES ${values.join(',\n')}`);
  return ids;
}

export interface MatchSpec {
  id: number;
  home: number;
  away: number;
  homeScore: number | null;
  awayScore: number | null;
  date?: string;
}

/** Competition '1_1' with the given matches; teams are created from the match sides. */
export async function addLeague(duck: Duck, matches: MatchSpec[]): Promise<void> {
  const c = duck.conn;
  await c.run(
    `INSERT INTO competitions VALUES ('1_1', 1, 1, 'Test League', '2020', 'league', ${matches.length}, ${matches.length})`,
  );
  const teams = [...new Set(matches.flatMap((m) => [m.home, m.away]))];
  for (const t of teams) await c.run(`INSERT INTO teams VALUES (${t}, '1_1', 'T${t}')`);
  for (const m of matches)
    await c.run(
      `INSERT INTO matches VALUES (${m.id}, '1_1', '${m.date ?? '2020-01-01'}', NULL, ${m.home}, ${m.away}, ${num(m.homeScore)}, ${num(m.awayScore)}, NULL, NULL)`,
    );
}
