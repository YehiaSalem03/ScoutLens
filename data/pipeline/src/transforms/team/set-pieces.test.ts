import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { rows } from '../../build/duck.ts';
import { applyTeamMetrics } from './apply.ts';
import { defaultTeamMetricConfig } from './config.ts';
import { goalRange } from './set-pieces.ts';
import { addLeague, addTeamEvents, addTeamShots, newDb } from './test-support.ts';
import type { TeamEv, TeamShot } from './test-support.ts';

type Row = Record<string, unknown>;
const q = (duck: Duck, sql: string): Promise<Row[]> => rows<Row>(duck.conn, sql);

/** Team 10 takes the restart, in its own possession, with player 7 at time 0. */
const restart = (passType: string, at: Partial<TeamEv> = {}): TeamEv => ({
  team: 10,
  type: 'Pass',
  outcome: 'Complete',
  passType,
  player: 7,
  x: 120,
  y: 0,
  endX: 110,
  endY: 40,
  tMs: 0,
  ...at,
});
const shot = (at: Partial<TeamShot> = {}): TeamShot => ({
  team: 10,
  xg: 0.1,
  player: 9,
  shotType: 'Open Play',
  tMs: 5000,
  ...at,
});

/** [origin, taker, seconds after the restart] */
type Expected = [string, number | null, number | null];
const CORNER: Expected = ['corner', 7, 5];
const OPEN: Expected = ['open_play', null, null];

interface Case {
  name: string;
  /** Events and shots in the order they happen; each case is its own possession. */
  steps: ({ ev: TeamEv } | { shot: TeamShot })[];
  expected: Expected[];
}

const ev = (e: TeamEv): { ev: TeamEv } => ({ ev: e });
const sh = (s: TeamShot): { shot: TeamShot } => ({ shot: s });
const throwIn = (x: number, endX: number, endY: number): TeamEv =>
  restart('Throw-in', { x, endX, endY });

const CASES: Case[] = [
  { name: 'corner', steps: [ev(restart('Corner')), sh(shot())], expected: [CORNER] },
  {
    name: 'exactly 20.000 s after a corner',
    steps: [ev(restart('Corner')), sh(shot({ tMs: 20_000 }))],
    expected: [['corner', 7, 20]],
  },
  {
    name: '20.001 s after a corner',
    steps: [ev(restart('Corner')), sh(shot({ tMs: 20_001 }))],
    expected: [OPEN],
  },
  {
    name: 'free kick from the halfway line (x 60)',
    steps: [ev(restart('Free Kick', { x: 60 })), sh(shot())],
    expected: [['free_kick', 7, 5]],
  },
  {
    name: 'free kick from x 59.9',
    steps: [ev(restart('Free Kick', { x: 59.9 })), sh(shot())],
    expected: [OPEN],
  },
  {
    name: 'throw from x 80 onto the corner of the box',
    steps: [ev(throwIn(80, 102, 18)), sh(shot())],
    expected: [['long_throw', 7, 5]],
  },
  { name: 'throw from x 79.9', steps: [ev(throwIn(79.9, 110, 40)), sh(shot())], expected: [OPEN] },
  {
    name: 'throw short of the box',
    steps: [ev(throwIn(100, 101.9, 40)), sh(shot())],
    expected: [OPEN],
  },
  {
    name: 'throw below the box',
    steps: [ev(throwIn(100, 110, 17.9)), sh(shot())],
    expected: [OPEN],
  },
  {
    name: 'throw above the box',
    steps: [ev(throwIn(100, 110, 62.1)), sh(shot())],
    expected: [OPEN],
  },
  {
    name: 'a short throw after a corner replaces the corner',
    steps: [ev(restart('Corner')), ev(throwIn(100, 90, 5)), sh(shot())],
    expected: [OPEN],
  },
  {
    name: "the other team's shot in the possession",
    steps: [ev(restart('Corner')), sh(shot({ team: 20 }))],
    expected: [OPEN],
  },
  {
    name: 'a direct free kick and its rebound',
    steps: [sh(shot({ shotType: 'Free Kick', player: 8, tMs: 0 })), sh(shot({ tMs: 3000 }))],
    expected: [
      ['direct_free_kick', 8, 0],
      ['free_kick', 8, 3],
    ],
  },
  {
    name: 'a penalty won from a corner, and its rebound',
    steps: [
      ev(restart('Corner')),
      sh(shot({ penalty: true, shotType: 'Penalty', tMs: 4000 })),
      sh(shot({ tMs: 6000 })),
    ],
    expected: [['penalty', null, null], OPEN],
  },
  {
    name: 'a direct corner and its rebound',
    steps: [sh(shot({ shotType: 'Corner', player: 8, tMs: 0 })), sh(shot({ tMs: 2000 }))],
    expected: [
      ['corner', 8, 0],
      ['corner', 8, 2],
    ],
  },
];

describe('the origin of a shot', () => {
  let duck: Duck;
  const ids = new Map<string, string[]>();

  beforeAll(async () => {
    duck = await newDb();
    await addLeague(duck, [
      { id: 1, home: 10, away: 20, homeScore: 0, awayScore: 0 },
      { id: 2, home: 20, away: 10, homeScore: null, awayScore: null },
    ]);
    let possession = 0;
    for (const c of CASES) {
      possession += 1;
      const made: string[] = [];
      for (const step of c.steps) {
        if ('ev' in step) await addTeamEvents(duck, [{ ...step.ev, possession }]);
        else made.push(...(await addTeamShots(duck, [{ ...step.shot, possession }])));
      }
      ids.set(c.name, made);
    }
    // A corner in one possession, a shot in the next.
    await addTeamEvents(duck, [restart('Corner', { possession: 100 })]);
    ids.set('a new possession', await addTeamShots(duck, [shot({ possession: 101 })]));
    // Neither a shoot-out kick nor a shot in a match without a score has a row.
    await addTeamShots(duck, [shot({ period: 5, penalty: true }), shot({ match: 2 })]);
    await applyTeamMetrics(duck.conn);
  });
  afterAll(() => duck.close());

  const origins = async (name: string): Promise<Expected[]> => {
    const out: Expected[] = [];
    for (const id of ids.get(name) ?? []) {
      const [r] = await q(
        duck,
        `SELECT origin, taker_id, seconds_after FROM shot_origin WHERE event_id = '${id}'`,
      );
      out.push([
        r?.['origin'] as string,
        r?.['taker_id'] as number | null,
        r?.['seconds_after'] as number | null,
      ]);
    }
    return out;
  };

  it.each(CASES)('$name', async ({ name, expected }) => {
    expect(await origins(name)).toEqual(expected);
  });

  it('does not carry a corner into a new possession', async () => {
    expect(await origins('a new possession')).toEqual([OPEN]);
  });

  it('leaves out shoot-outs and matches without a score', async () => {
    const made = [...ids.values()].flat().length;
    const [r] = await q(duck, 'SELECT count(*)::INTEGER AS n FROM shot_origin');
    expect(r?.['n']).toBe(made);
  });
});

/**
 * Match 1: team 10 at home to team 20, 3-1. Counted by hand:
 *
 * Team 10
 *   3 corners: the first gives a goal (xG 0.3) and a saved shot (0.1), the other two nothing.
 *   1 opponent-half free kick, no shot. 1 own-half free kick, then a shot (0.05): open play.
 *   1 long throw, then a shot (0.2). 1 direct free kick (0.04). 1 penalty, scored (0.76).
 *   1 own goal in its favour.
 * Team 20
 *   1 corner, then a goal (0.5). 1 open-play shot (0.15).
 *
 * So team 10 for: corner 3 taken, 2 shots, 1 goal, 0.4 xG; free_kick 1, 0, 0, 0; direct 1, 1, 0,
 * 0.04; long_throw 1, 1, 0, 0.2; set_pieces 6 taken, 4 shots, 1 goal, 0.64 xG; penalty 1 shot,
 * 1 goal, 0.76; open_play 1 shot, 0 goals, 0.05. With the own goal: 3 goals.
 */
async function seedMatch(xg = true): Promise<Duck> {
  const duck = await newDb();
  await addLeague(duck, [{ id: 1, home: 10, away: 20, homeScore: 3, awayScore: 1 }]);
  const v = (n: number): number | null => (xg ? n : null);
  const at = (possession: number): { possession: number; tMs: number } => ({
    possession,
    tMs: 2000,
  });

  await addTeamEvents(duck, [restart('Corner', { possession: 1 })]);
  await addTeamShots(duck, [shot({ ...at(1), xg: v(0.3), goal: true })]);
  await addTeamShots(duck, [shot({ ...at(1), xg: v(0.1) })]);
  await addTeamEvents(duck, [
    restart('Corner', { possession: 2 }),
    restart('Corner', { possession: 3, player: 8 }),
    restart('Free Kick', { possession: 4, x: 80, player: 8 }),
    restart('Free Kick', { possession: 5, x: 40 }),
  ]);
  await addTeamShots(duck, [shot({ ...at(5), xg: v(0.05) })]);
  await addTeamEvents(duck, [restart('Throw-in', { possession: 6, x: 100, player: 8 })]);
  await addTeamShots(duck, [
    shot({ ...at(6), xg: v(0.2) }),
    shot({ possession: 7, xg: v(0.04), shotType: 'Free Kick', player: 8 }),
    shot({ possession: 8, xg: v(0.76), shotType: 'Penalty', penalty: true, goal: true }),
  ]);
  await addTeamEvents(duck, [{ team: 10, type: 'Own Goal For', possession: 9 }]);

  await addTeamEvents(duck, [restart('Corner', { team: 20, possession: 10, player: 21 })]);
  await addTeamShots(duck, [
    shot({ ...at(10), team: 20, player: 22, xg: v(0.5), goal: true }),
    shot({ possession: 11, team: 20, player: 22, xg: v(0.15) }),
  ]);
  return duck;
}

const totals = (duck: Duck, team: number, side: string): Promise<Row[]> =>
  q(
    duck,
    `SELECT origin, restarts, shots, goals, round(xg, 9) AS xg FROM team_set_piece
     WHERE team_id = ${team} AND side = '${side}' ORDER BY origin`,
  );
const row = (
  origin: string,
  restarts: number | null,
  shots: number,
  goals: number,
  xg: number,
) => ({
  origin,
  restarts,
  shots,
  goals,
  xg,
});

describe('team_set_piece', () => {
  let duck: Duck;
  beforeAll(async () => {
    duck = await seedMatch();
    await applyTeamMetrics(duck.conn);
  });
  afterAll(() => duck.close());

  it('adds up restarts, shots, goals and xG for each type, zeros included', async () => {
    expect(await totals(duck, 10, 'for')).toEqual([
      row('corner', 3, 2, 1, 0.4),
      row('direct_free_kick', 1, 1, 0, 0.04),
      row('free_kick', 1, 0, 0, 0),
      row('long_throw', 1, 1, 0, 0.2),
      row('open_play', null, 1, 0, 0.05),
      row('penalty', null, 1, 1, 0.76),
      row('set_pieces', 6, 4, 1, 0.64),
    ]);
    expect(await totals(duck, 20, 'for')).toEqual([
      row('corner', 1, 1, 1, 0.5),
      row('direct_free_kick', 0, 0, 0, 0),
      row('free_kick', 0, 0, 0, 0),
      row('long_throw', 0, 0, 0, 0),
      row('open_play', null, 1, 0, 0.15),
      row('penalty', null, 0, 0, 0),
      row('set_pieces', 1, 1, 1, 0.5),
    ]);
  });

  it("reads 'against' as the opponent's 'for'", async () => {
    expect(await totals(duck, 10, 'against')).toEqual(await totals(duck, 20, 'for'));
    expect(await totals(duck, 20, 'against')).toEqual(await totals(duck, 10, 'for'));
  });

  it("closes on the team's goals and xG once own goals are added", async () => {
    const [r] = await q(
      duck,
      `SELECT sum(p.goals) + s.own_goals_for = s.gf AS goals, abs(sum(p.xg) - s.xg_for) < 1e-9 AS xg
       FROM team_set_piece p JOIN team_season s USING (comp_season, team_id)
       WHERE p.side = 'for' AND p.origin <> 'set_pieces' AND p.team_id = 10
       GROUP BY s.own_goals_for, s.gf, s.xg_for`,
    );
    expect(r).toEqual({ goals: true, xg: true });
  });

  it('gives the usual range of goals on every row with xG', async () => {
    // Team 20's one corner shot of 0.5: no goal half the time, one goal otherwise.
    const [r] = await q(
      duck,
      `SELECT goals_lo, goals_hi FROM team_set_piece WHERE team_id = 20 AND side = 'for' AND origin = 'corner'`,
    );
    expect(r).toEqual({ goals_lo: 0, goals_hi: 1 });
  });

  it('works the range out from the exact distribution', () => {
    // Three 0.9 shots: P(0..3) = .001 .027 .243 .729, cumulative .001 .028 .271 1.
    // The 10% tail is reached at 2 goals, the 90% point only at 3.
    expect(goalRange([0.9, 0.9, 0.9], 0.8)).toEqual([2, 3]);
    // Two 0.5 shots: cumulative .25 .75 1.
    expect(goalRange([0.5, 0.5], 0.8)).toEqual([0, 2]);
    expect(goalRange([], 0.8)).toEqual([0, 0]);
  });

  it('leaves xG and the goal range NULL without the model, never 0', async () => {
    const bare = await seedMatch(false);
    await applyTeamMetrics(bare.conn);
    const [r] = await q(
      bare,
      `SELECT shots, goals, xg, goals_lo, goals_hi FROM team_set_piece
       WHERE team_id = 10 AND side = 'for' AND origin = 'set_pieces'`,
    );
    expect(r).toEqual({ shots: 4, goals: 1, xg: null, goals_lo: null, goals_hi: null });
    bare.close();
  });

  it('is idempotent: running again gives the same rows', async () => {
    const all = 'SELECT * FROM team_set_piece ORDER BY comp_season, team_id, side, origin';
    const before = await q(duck, all);
    expect(before).toHaveLength(2 * 2 * 7);
    await applyTeamMetrics(duck.conn);
    expect(await q(duck, all)).toEqual(before);
  });
});

/**
 * Teams 10 and 20 meet twice (0-0). `corners[m]` is [team 10's, team 20's] corner shots in match
 * m, each of xG 0.1.
 */
async function seedRanks(corners: [number, number][], xg: number | null = 0.1): Promise<Duck> {
  const duck = await newDb();
  await addLeague(
    duck,
    corners.map((_, i) => ({ id: i + 1, home: 10, away: 20, homeScore: 0, awayScore: 0 })),
  );
  let possession = 0;
  for (const [i, both] of corners.entries()) {
    for (const [side, n] of both.entries()) {
      const team = side === 0 ? 10 : 20;
      for (let k = 0; k < n; k++) {
        possession += 1;
        const match = i + 1;
        await addTeamEvents(duck, [restart('Corner', { team, match, possession })]);
        await addTeamShots(duck, [shot({ team, match, possession, xg })]);
      }
    }
  }
  return duck;
}

const ranks = (duck: Duck, origin: string): Promise<Row[]> =>
  q(
    duck,
    `SELECT team_id, side, rank_shots, rank_shots_lo, rank_shots_hi, rank_xg, rank_xg_lo, rank_xg_hi
     FROM team_set_piece WHERE origin = '${origin}' ORDER BY side DESC, team_id`,
  );
/** A rank and its likely range, the same for shots and xG. */
const rank = (team: number, side: string, r: number, lo = r, hi = r) => ({
  team_id: team,
  side,
  rank_shots: r,
  rank_shots_lo: lo,
  rank_shots_hi: hi,
  rank_xg: r,
  rank_xg_lo: lo,
  rank_xg_hi: hi,
});

describe('set-piece ranks', () => {
  const run = async (duck: Duck, resamples?: number): Promise<Duck> => {
    const cfg = defaultTeamMetricConfig();
    if (resamples !== undefined) cfg.setPieces.resamples = resamples;
    await applyTeamMetrics(duck.conn, cfg);
    return duck;
  };

  it('ranks most first for, fewest first against, with no spread when every match is alike', async () => {
    const duck = await run(
      await seedRanks([
        [1, 0],
        [1, 0],
      ]),
    );
    const expected = [
      rank(10, 'for', 1),
      rank(20, 'for', 2),
      // Team 10 concedes nothing: first. Team 20 concedes one a match.
      rank(10, 'against', 1),
      rank(20, 'against', 2),
    ];
    expect(await ranks(duck, 'corner')).toEqual(expected);
    expect(await ranks(duck, 'set_pieces')).toEqual(expected);
    duck.close();
  });

  it('shares a tied rank and widens the range by what the matches could have given', async () => {
    // For: team 10 has 2 then 0, team 20 has 1 and 1, so both average 1. Redrawing team 10's two
    // matches gives 2 (a quarter of rounds), 1 (half) or 0 (a quarter): it is first in three
    // quarters of rounds and second in one quarter. Team 20 is second only when team 10 draws 2.
    const duck = await run(
      await seedRanks([
        [2, 1],
        [0, 1],
      ]),
    );
    const [a, b, c, d] = await ranks(duck, 'corner');
    expect(a).toEqual(rank(10, 'for', 1, 1, 2));
    expect(b).toEqual(rank(20, 'for', 1, 1, 2));
    // Against mirrors it: each concedes one a match on average.
    expect(c).toEqual(rank(10, 'against', 1, 1, 2));
    expect(d).toEqual(rank(20, 'against', 1, 1, 2));
    duck.close();
  });

  it('always holds the observed rank, even after a single resample', async () => {
    const duck = await run(
      await seedRanks([
        [3, 1],
        [0, 1],
      ]),
      1,
    );
    const bad = await q(
      duck,
      `SELECT * FROM team_set_piece
       WHERE rank_shots NOT BETWEEN rank_shots_lo AND rank_shots_hi
          OR rank_xg NOT BETWEEN rank_xg_lo AND rank_xg_hi`,
    );
    expect(bad).toEqual([]);
    duck.close();
  });

  it('gives two builds of the same data the same ranges', async () => {
    const all = 'SELECT * FROM team_set_piece ORDER BY team_id, side, origin';
    const corners: [number, number][] = [
      [3, 1],
      [0, 2],
      [1, 0],
    ];
    const first = await run(await seedRanks(corners), 50);
    const second = await run(await seedRanks(corners), 50);
    expect(await q(second, all)).toEqual(await q(first, all));
    first.close();
    second.close();
  });

  it('ranks only corners and the set-piece total, and no xG rank without the model', async () => {
    const duck = await run(await seedRanks([[1, 0]], null));
    const ranked = await q(
      duck,
      `SELECT DISTINCT origin FROM team_set_piece WHERE rank_shots IS NOT NULL ORDER BY origin`,
    );
    expect(ranked).toEqual([{ origin: 'corner' }, { origin: 'set_pieces' }]);
    const xg = await q(duck, 'SELECT count(rank_xg)::INTEGER AS n FROM team_set_piece');
    expect(xg).toEqual([{ n: 0 }]);
    duck.close();
  });
});

describe('team_set_piece_taker', () => {
  const takers = (duck: Duck): Promise<Row[]> =>
    q(
      duck,
      `SELECT team_id, player_id, corners, free_kicks, long_throws, direct_free_kicks, direct_goals,
         shots, goals, round(xg, 9) AS xg FROM team_set_piece_taker ORDER BY team_id, player_id`,
    );
  const taker = (
    team: number,
    player: number,
    [corners, freeKicks, longThrows, direct]: number[],
    [shots, goals, xg]: number[],
  ) => ({
    team_id: team,
    player_id: player,
    corners,
    free_kicks: freeKicks,
    long_throws: longThrows,
    direct_free_kicks: direct,
    direct_goals: 0,
    shots,
    goals,
    xg,
  });

  it('counts what each player took and what followed, direct attempts apart', async () => {
    const duck = await seedMatch();
    await applyTeamMetrics(duck.conn);
    // Player 7: corners in possessions 1 and 2 (2 shots, 1 goal, 0.4 xG from the first); the
    // own-half free kick is not counted. Player 8: a corner, a free kick, a long throw (1 shot, 0.2)
    // and the direct free kick, whose own shot is not "what followed". Player 21 (team 20): one
    // corner, one goal of 0.5.
    expect(await takers(duck)).toEqual([
      taker(10, 7, [2, 0, 0, 0], [2, 1, 0.4]),
      taker(10, 8, [1, 1, 1, 1], [1, 0, 0.2]),
      taker(20, 21, [1, 0, 0, 0], [1, 1, 0.5]),
    ]);
    duck.close();
  });

  it('counts a scored direct free kick, and credits its rebound to the shooter', async () => {
    const duck = await newDb();
    await addLeague(duck, [{ id: 1, home: 10, away: 20, homeScore: 1, awayScore: 0 }]);
    await addTeamShots(duck, [
      shot({ possession: 1, tMs: 0, player: 8, shotType: 'Free Kick', goal: true }),
      shot({ possession: 1, tMs: 2000 }),
    ]);
    await applyTeamMetrics(duck.conn);
    expect(await takers(duck)).toEqual([
      { ...taker(10, 8, [0, 0, 0, 1], [1, 0, 0.1]), direct_goals: 1 },
    ]);
    duck.close();
  });
});
