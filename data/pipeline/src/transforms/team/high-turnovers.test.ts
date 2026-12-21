import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { rows } from '../../build/duck.ts';
import { applyTeamMetrics } from './apply.ts';
import { defaultTeamMetricConfig } from './config.ts';
import { addLeague, addTeamEvents, newDb } from './test-support.ts';

/**
 * Match 1: team 10 at home to team 20. Match 2: team 20 at home to team 10. The default line is
 * 40 m from goal: x >= 120 - 40 x 1.0936 = 76.256 in the team's own frame. Counted by hand:
 *
 * Match 1, team 10:
 *   poss 1, Regular Play: team 20's pressure (in team 20's frame, so not a start), then team 10's
 *     recovery at x 80, a pass and a shot. A high turnover that ended in a shot.
 *   poss 2, From Counter: interception at x 77, a pass. A high turnover, no shot.
 *   poss 3, Regular Play: recovery at x 76 (just short of the line), then a shot at x 100. Not one:
 *     only where the possession starts counts.
 *   poss 4, From Throw In: a pass at x 100 and a shot. Not one: a restart, not a ball won.
 *   poss 6, Regular Play: an event with no location, then a carry at x 90. A high turnover: the
 *     first event with a location decides.
 *   poss 7, Regular Play in the shoot-out period: not a match event.
 * Match 1, team 20:
 *   poss 5, Regular Play: interception at x 85 and a shot. A high turnover that ended in a shot.
 * Match 2, team 20:
 *   poss 1, Regular Play: recovery at x 95. A high turnover, no shot.
 *
 * Totals: team 10 has 3 (1 with a shot) in match 1 and none in match 2; team 20 has 1 (1 shot) and 1.
 */
async function seed(): Promise<Duck> {
  const duck = await newDb();
  await addLeague(duck, [
    { id: 1, home: 10, away: 20, homeScore: 1, awayScore: 1 },
    { id: 2, home: 20, away: 10, homeScore: 0, awayScore: 0 },
  ]);
  const t10 = { team: 10, match: 1 };
  await addTeamEvents(duck, [
    { team: 20, possessionTeam: 10, possession: 1, match: 1, type: 'Pressure', x: 30, y: 40 },
    { ...t10, possession: 1, type: 'Ball Recovery', x: 80, y: 40 },
    { ...t10, possession: 1, type: 'Pass', outcome: 'Complete', x: 82, y: 40 },
    { ...t10, possession: 1, type: 'Shot', x: 105, y: 40 },
    { ...t10, possession: 2, pattern: 'From Counter', type: 'Interception', x: 77, y: 30 },
    {
      ...t10,
      possession: 2,
      pattern: 'From Counter',
      type: 'Pass',
      outcome: 'Complete',
      x: 78,
      y: 30,
    },
    { ...t10, possession: 3, type: 'Ball Recovery', x: 76, y: 30 },
    { ...t10, possession: 3, type: 'Shot', x: 100, y: 40 },
    {
      ...t10,
      possession: 4,
      pattern: 'From Throw In',
      type: 'Pass',
      outcome: 'Complete',
      x: 100,
      y: 0,
    },
    { ...t10, possession: 4, pattern: 'From Throw In', type: 'Shot', x: 108, y: 40 },
    { team: 20, match: 1, possession: 5, type: 'Interception', x: 85, y: 50 },
    { team: 20, match: 1, possession: 5, type: 'Shot', x: 104, y: 40 },
    { ...t10, possession: 6, type: 'Ball Receipt*' },
    { ...t10, possession: 6, type: 'Carry', x: 90, y: 40 },
    { ...t10, possession: 7, period: 5, type: 'Ball Recovery', x: 110, y: 40 },
    { team: 20, match: 2, possession: 1, type: 'Ball Recovery', x: 95, y: 40 },
  ]);
  return duck;
}

type Row = Record<string, number | null>;
let duck: Duck;
const q = (sql: string): Promise<Row[]> => rows<Row>(duck.conn, sql);

beforeAll(async () => {
  duck = await seed();
  await applyTeamMetrics(duck.conn);
});
afterAll(() => duck.close());

describe('high turnovers', () => {
  it('counts open-play possessions started within 40 m of goal, and the ones that ended in a shot', async () => {
    expect(
      await q(
        `SELECT match_id, team_id, high_turnovers, high_turnover_shots FROM team_match ORDER BY match_id, team_id`,
      ),
    ).toEqual([
      { match_id: 1, team_id: 10, high_turnovers: 3, high_turnover_shots: 1 },
      { match_id: 1, team_id: 20, high_turnovers: 1, high_turnover_shots: 1 },
      { match_id: 2, team_id: 10, high_turnovers: 0, high_turnover_shots: 0 },
      { match_id: 2, team_id: 20, high_turnovers: 1, high_turnover_shots: 0 },
    ]);
  });

  it('adds up the season and ranks per match played, ties sharing a rank', async () => {
    expect(
      await q(
        `SELECT team_id, high_turnovers, high_turnover_shots, league_rank_high_turnovers,
           league_rank_high_turnover_shots FROM team_season ORDER BY team_id`,
      ),
    ).toEqual([
      {
        team_id: 10,
        high_turnovers: 3,
        high_turnover_shots: 1,
        league_rank_high_turnovers: 1,
        league_rank_high_turnover_shots: 1,
      },
      {
        team_id: 20,
        high_turnovers: 2,
        high_turnover_shots: 1,
        league_rank_high_turnovers: 2,
        league_rank_high_turnover_shots: 1,
      },
    ]);
  });

  it('moves the line with the tunable: at 44 m the recovery at x 76 counts too', async () => {
    const cfg = defaultTeamMetricConfig();
    expect(cfg.highTurnoverMinX).toBeCloseTo(76.256, 3);
    await applyTeamMetrics(duck.conn, { ...cfg, highTurnoverMinX: 120 - 44 });
    const [r] = await q(
      `SELECT high_turnovers, high_turnover_shots FROM team_match WHERE match_id = 1 AND team_id = 10`,
    );
    expect(r).toEqual({ high_turnovers: 4, high_turnover_shots: 2 });
    await applyTeamMetrics(duck.conn, cfg);
  });
});
