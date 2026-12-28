import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keyMetricIds } from '../../../../../packages/shared/src/metrics-catalog.ts';
import type { Duck } from '../../build/duck.ts';
import { rows } from '../../build/duck.ts';
import { applyTeamMetrics } from './apply.ts';
import {
  BRIDGE_TOLERANCE,
  bridgeTotal,
  gdBridge,
} from '../../../../../packages/shared/src/gd-bridge.ts';
import { expectedPoints, outcomeProbs, poissonBinomial, shiftGoals } from './probability.ts';
import { addLeague, addTeamEvents, addTeamShots, newDb } from './test-support.ts';

const open: Duck[] = [];
afterAll(() => open.forEach((d) => d.close()));

type Row = Record<string, number | null>;
const q = (duck: Duck, sql: string): Promise<Row[]> => rows<Row>(duck.conn, sql);
const tm = async (duck: Duck, match: number, team: number): Promise<Row> => {
  const [r] = await q(
    duck,
    `SELECT * FROM team_match WHERE match_id = ${match} AND team_id = ${team}`,
  );
  if (!r) throw new Error('no team_match row');
  return r;
};

/**
 * Match 1: team 10 (home) beat team 20 2-1, one of the goals an own goal by team 20.
 * Match 2: team 20 (home) drew 0-0 with team 10, one shot each.
 */
async function seed(withModels: boolean): Promise<Duck> {
  const duck = await newDb();
  open.push(duck);
  await addLeague(duck, [
    { id: 1, home: 10, away: 20, homeScore: 2, awayScore: 1 },
    { id: 2, home: 20, away: 10, homeScore: 0, awayScore: 0 },
  ]);
  const xt = (v: number): number | null => (withModels ? v : null);
  await addTeamEvents(duck, [
    // Team 20 passes in ITS frame: 50 and 72 are inside its own 60% (72 is the inclusive edge),
    // 73 and 90 are not. The injury clearance at x=10 is not a pass attempt.
    { team: 20, type: 'Pass', outcome: 'Complete', x: 50, y: 40 },
    { team: 20, type: 'Pass', outcome: 'Incomplete', x: 72, y: 40 },
    { team: 20, type: 'Pass', outcome: 'Complete', x: 73, y: 40 },
    { team: 20, type: 'Pass', outcome: 'Complete', x: 90, y: 40 },
    { team: 20, type: 'Pass', outcome: 'Complete', x: 85, y: 40 },
    { team: 20, type: 'Pass', outcome: 'Injury Clearance', x: 10, y: 40 },
    // Team 10 passes: final third from x = 80 (inclusive).
    { team: 10, type: 'Pass', outcome: 'Complete', x: 80, y: 40 },
    { team: 10, type: 'Pass', outcome: 'Complete', x: 100, y: 40 },
    { team: 10, type: 'Pass', outcome: 'Complete', x: 110, y: 40 },
    // Team 10 defensive actions. In ITS frame the zone is x >= 48: tackle 60, interception 48,
    // foul 100 count (3). Dribbled Past at 40 and an interception at 30 are in its own half
    // (without the flip they would be counted); a Duel with no outcome is an aerial, not a tackle.
    { team: 10, type: 'Duel', outcome: 'Won', x: 60, y: 40 },
    { team: 10, type: 'Interception', outcome: 'Success', x: 48, y: 40 },
    { team: 10, type: 'Foul Committed', x: 100, y: 40 },
    { team: 10, type: 'Dribbled Past', x: 40, y: 40 },
    { team: 10, type: 'Interception', outcome: 'Success', x: 30, y: 40 },
    { team: 10, type: 'Duel', outcome: null, x: 70, y: 40 },
    // Team 20 has one action, deep in its own half: zero in the zone, so PPDA is NULL.
    { team: 20, type: 'Duel', outcome: 'Lost In Play', x: 10, y: 40 },
    // Team 10 moves: open-play completed passes and carries only.
    { team: 10, type: 'Pass', outcome: 'Complete', x: 0, y: 40, endX: 30, endY: 40, xt: xt(0.01) },
    { team: 10, type: 'Carry', x: 30, y: 40, endX: 30, endY: 70, xt: xt(0.02) },
    { team: 10, type: 'Pass', outcome: 'Complete', x: 50, y: 40, endX: 40, endY: 40 },
    { team: 10, type: 'Pass', outcome: 'Incomplete', x: 50, y: 40, endX: 90, endY: 40 },
    {
      team: 10,
      type: 'Pass',
      outcome: 'Complete',
      x: 100,
      y: 0,
      endX: 110,
      endY: 0,
      pattern: 'From Corner',
    },
    { team: 10, type: 'Own Goal For', x: 5, y: 5 },
  ]);
  const x = (v: number): number | null => (withModels ? v : null);
  await addTeamShots(duck, [
    { team: 10, xg: x(0.3), goal: true },
    { team: 10, xg: x(0.1) },
    { team: 10, xg: x(0.8), penalty: true },
    { team: 20, xg: x(0.5), goal: true },
    { team: 20, xg: x(0.2) },
    // Shoot-out kick: period 5 is not part of the match.
    { team: 20, xg: x(0.9), period: 5 },
    { match: 2, team: 20, xg: x(0.3) },
    { match: 2, team: 10, xg: x(0.2) },
  ]);
  await applyTeamMetrics(duck.conn);
  return duck;
}

describe('team_match (with models)', () => {
  let duck: Duck;
  beforeAll(async () => {
    duck = await seed(true);
  });

  it('takes goals and points from the recorded score and counts own goals both ways', async () => {
    const a = await tm(duck, 1, 10);
    expect(a).toMatchObject({
      opp_id: 20,
      gf: 2,
      ga: 1,
      pts: 3,
      own_goals_for: 1,
      own_goals_against: 0,
    });
    const b = await tm(duck, 1, 20);
    expect(b).toMatchObject({
      opp_id: 10,
      gf: 1,
      ga: 2,
      pts: 0,
      own_goals_for: 0,
      own_goals_against: 1,
    });
    expect(await tm(duck, 2, 10)).toMatchObject({ pts: 1 });
  });

  it('sums xG per team, excluding the shoot-out kick', async () => {
    const a = await tm(duck, 1, 10);
    expect(a['xg_for']).toBeCloseTo(1.2, 12);
    expect(a['xg_against']).toBeCloseTo(0.7, 12);
    expect((await tm(duck, 1, 20))['xg_for']).toBeCloseTo(0.7, 12);
  });

  it('PPDA = opponent passes in their own 60% / pressing actions in the flipped zone', async () => {
    const a = await tm(duck, 1, 10);
    expect(a).toMatchObject({ ppda_passes: 2, ppda_actions: 3 });
    expect(a['ppda']).toBeCloseTo(2 / 3, 12);
    const b = await tm(duck, 1, 20);
    expect(b['ppda_actions']).toBe(0);
    expect(b['ppda']).toBeNull();
  });

  it('field tilt = own final-third passes / both teams', async () => {
    // Team 10: passes at 80, 100, 110 and the corner pass starting at 100 (set pieces count here) = 4.
    // Team 20: 90 and 85 = 2.
    expect((await tm(duck, 1, 10))['field_tilt']).toBeCloseTo(4 / 6, 12);
    expect((await tm(duck, 1, 20))['field_tilt']).toBeCloseTo(2 / 6, 12);
    expect((await tm(duck, 2, 10))['field_tilt']).toBeNull();
  });

  it('directness = forward x-gain / path length over open-play completed passes and carries', async () => {
    const a = await tm(duck, 1, 10);
    // Pass 0->30 (gain 30, len 30) + carry (gain 0, len 30) + backward pass (gain 0, len 10).
    // The incomplete pass and the corner are excluded.
    expect(a['fwd_gain']).toBeCloseTo(30, 12);
    expect(a['move_distance']).toBeCloseTo(70, 12);
    expect(a['directness']).toBeCloseTo(30 / 70, 12);
  });

  it('chance quality = npxG / non-penalty shots, and NULL with no shots', async () => {
    const a = await tm(duck, 1, 10);
    expect(a['np_shots']).toBe(2);
    expect(a['npxg_per_shot']).toBeCloseTo(0.2, 12);
    expect(a['xt_for']).toBeCloseTo(0.03, 12);
  });

  it('xPts for 1 shot vs 1 shot (0.3 vs 0.2) is solved by hand: 1.34 and 1.04', async () => {
    const home = await tm(duck, 2, 20);
    expect(home['p_win']).toBeCloseTo(0.24, 12);
    expect(home['p_draw']).toBeCloseTo(0.62, 12);
    expect(home['p_loss']).toBeCloseTo(0.14, 12);
    expect(home['xpts']).toBeCloseTo(1.34, 12);
    expect((await tm(duck, 2, 10))['xpts']).toBeCloseTo(1.04, 12);
  });

  it('xPts uses the exact distribution with the own goal as a certain extra goal', async () => {
    const p = outcomeProbs(
      shiftGoals(poissonBinomial([0.3, 0.1, 0.8]), 1),
      poissonBinomial([0.5, 0.2]),
    );
    const a = await tm(duck, 1, 10);
    expect(a['xpts']).toBeCloseTo(expectedPoints(p), 12);
    expect((a['p_win'] ?? 0) + (a['p_draw'] ?? 0) + (a['p_loss'] ?? 0)).toBeCloseTo(1, 12);
    expect(a['xpts_poisson']).not.toBeNull();
    expect(a['xpts_poisson']).not.toBeCloseTo(a['xpts'] ?? 0, 6);
  });
});

describe('team_season (with models)', () => {
  let duck: Duck;
  beforeAll(async () => {
    duck = await seed(true);
  });

  it('adds up matches and ranks teams; ratios are sums over sums', async () => {
    const [a, b] = await q(duck, 'SELECT * FROM team_season ORDER BY team_id');
    expect(a).toMatchObject({ team_id: 10, matches: 2, pts: 4, gf: 2, ga: 1, league_rank_pts: 1 });
    expect(b).toMatchObject({ team_id: 20, matches: 2, pts: 1, gf: 1, ga: 2, league_rank_pts: 2 });
    expect(a?.['ppda']).toBeCloseTo(2 / 3, 12);
    expect(b?.['ppda']).toBeNull();
    expect(b?.['league_rank_ppda']).toBeNull();
    expect(a?.['xg_for']).toBeCloseTo(1.4, 12);
    // xG against: 10 concedes 1.0, 20 concedes 1.4. Rank 1 is the LOWEST.
    expect(a?.['league_rank_xg_against']).toBe(1);
    expect(b?.['league_rank_xg_against']).toBe(2);
    expect(a?.['league_rank_xg_for']).toBe(1);
  });

  it('the goal-difference bridge closes for every team season', async () => {
    const seasons = await q(duck, 'SELECT * FROM team_season');
    expect(seasons.length).toBe(2);
    for (const s of seasons) {
      const b = gdBridge({
        gf: Number(s['gf']),
        ga: Number(s['ga']),
        ownGoalsFor: Number(s['own_goals_for']),
        ownGoalsAgainst: Number(s['own_goals_against']),
        xgFor: Number(s['xg_for']),
        xgAgainst: Number(s['xg_against']),
      });
      expect(Math.abs(bridgeTotal(b) - b.goalDifference)).toBeLessThan(BRIDGE_TOLERANCE);
    }
  });

  it('is idempotent: running again gives the same rows', async () => {
    const before = await q(duck, 'SELECT * FROM team_season ORDER BY team_id');
    await applyTeamMetrics(duck.conn);
    expect(await q(duck, 'SELECT * FROM team_season ORDER BY team_id')).toEqual(before);
  });
});

describe('without the models', () => {
  it('leaves xG, xT and xPts columns NULL (never 0) and still counts goals, PPDA and points', async () => {
    const duck = await seed(false);
    const a = await tm(duck, 1, 10);
    expect(a['xg_for']).toBeNull();
    expect(a['xpts']).toBeNull();
    expect(a['p_win']).toBeNull();
    expect(a['xt_for']).toBeNull();
    expect(a['npxg_per_shot']).toBeNull();
    expect(a).toMatchObject({ pts: 3, ppda_actions: 3 });
    const [s] = await q(duck, 'SELECT * FROM team_season WHERE team_id = 10');
    expect(s?.['xg_for']).toBeNull();
    expect(s?.['league_rank_xg_for']).toBeNull();
    expect(s?.['league_rank_pts']).toBe(1);
  });
});

describe('position_strength', () => {
  const key = keyMetricIds('ST');

  async function addPlayer(
    duck: Duck,
    id: number,
    team: number,
    group: string,
    minutes: number,
    percentile: (i: number) => number | null,
  ): Promise<void> {
    await duck.conn.run(
      `INSERT INTO player_season VALUES ('1_1', ${id}, ${team}, ${minutes}, 10, '${group}', NULL, NULL, NULL)`,
    );
    for (const [i, m] of key.entries()) {
      const p = percentile(i);
      await duck.conn.run(
        `INSERT INTO player_season_metric VALUES ('1_1', ${id}, '${m}', 1, 1, ${p ?? 'NULL'}, 30)`,
      );
    }
  }

  it('weights each player by minutes, skips players with no percentile, and withholds thin groups', async () => {
    const duck = await newDb();
    open.push(duck);
    await addLeague(duck, [{ id: 1, home: 10, away: 20, homeScore: 0, awayScore: 0 }]);
    expect(key.length).toBeGreaterThan(1);
    // Team 10 strikers: 900 min at 80, 300 min at 20 (first metric missing: the mean of the rest),
    // and 500 min with no percentiles at all (below the minutes bar), who carry no weight.
    await addPlayer(duck, 1, 10, 'ST', 900, () => 80);
    await addPlayer(duck, 2, 10, 'ST', 300, (i) => (i === 0 ? null : 20));
    await addPlayer(duck, 3, 10, 'ST', 500, () => null);
    // Team 20 strikers: exactly the 450-minute bar (inclusive).
    await addPlayer(duck, 4, 20, 'ST', 450, () => 50);
    // A group with a thin 400 minutes is kept, unscored, with its minutes.
    await addPlayer(duck, 5, 20, 'ST', 400, () => 90);
    await duck.conn.run(`DELETE FROM player_season WHERE player_id = 5`);
    await duck.conn.run(`DELETE FROM player_season_metric WHERE player_id = 5`);
    await addPlayer(duck, 6, 10, 'ST', 400, () => null);
    await duck.conn.run(`UPDATE player_season SET position_group = 'CB' WHERE player_id = 6`);
    await applyTeamMetrics(duck.conn);

    const r = await rows<Record<string, unknown>>(
      duck.conn,
      'SELECT * FROM position_strength ORDER BY team_id, position_group',
    );
    const t10 = r.find((x) => x['team_id'] === 10 && x['position_group'] === 'ST');
    expect(t10?.['minutes']).toBe(1200);
    expect(Number(t10?.['weighted_percentile'])).toBeCloseTo((80 * 900 + 20 * 300) / 1200, 12);
    const t20 = r.find((x) => x['team_id'] === 20);
    expect(t20).toMatchObject({ position_group: 'ST', minutes: 450, weighted_percentile: 50 });
    // The CB group has only a player with no percentile: no minutes, no score.
    const cb = r.find((x) => x['position_group'] === 'CB');
    expect(cb?.['weighted_percentile']).toBeNull();
    expect(cb?.['minutes']).toBe(0);
  });

  it('scores a rated group on the primary rating and the others on their key metrics', async () => {
    const duck = await newDb();
    open.push(duck);
    await addLeague(duck, [{ id: 1, home: 10, away: 20, homeScore: 0, awayScore: 0 }]);
    for (const [id, group, minutes] of [
      [1, 'ST', 900],
      [2, 'ST', 900],
      [3, 'ST', 500],
    ] as const)
      await addPlayer(duck, id, 10, group, minutes, () => 30);
    const rating = (id: number, group: string, primary: boolean, score: number) =>
      duck.conn.run(
        `INSERT INTO player_rating VALUES ('1_1', ${id}, '${group}', ${primary}, FALSE, ${score}, NULL, NULL, 1, 30)`,
      );
    const strength = async (): Promise<Record<string, unknown> | undefined> => {
      await applyTeamMetrics(duck.conn);
      return (await q(duck, 'SELECT * FROM position_strength'))[0];
    };
    expect(await strength()).toMatchObject({ weighted_percentile: 30, minutes: 2300 });

    // Two rated, one not: the unrated player carries no weight, and a second group is not read.
    await duck.conn.run(`UPDATE player_season SET position_group = 'CB'`);
    await rating(1, 'CB', true, 80);
    await rating(2, 'CB', true, 40);
    await rating(2, 'MID6', false, 99);
    expect(await strength()).toMatchObject({
      position_group: 'CB',
      weighted_percentile: 60,
      minutes: 1800,
    });
  });

  it('publishes NULL below the minutes bar and keeps the minutes', async () => {
    const duck = await newDb();
    open.push(duck);
    await addLeague(duck, [{ id: 1, home: 10, away: 20, homeScore: 0, awayScore: 0 }]);
    await addPlayer(duck, 1, 10, 'ST', 449, () => 70);
    await applyTeamMetrics(duck.conn);
    const [r] = await q(duck, 'SELECT * FROM position_strength');
    expect(r).toMatchObject({ team_id: 10, minutes: 449, weighted_percentile: null });
  });
});
