import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * Crossing and entry passes over two matches, so the per-match rows have something to add up.
 * Player 1 is a full-back and player 2 a central midfielder. The box is x >= 102 with
 * 18 <= y <= 62, the final third x >= 80, and both edges are inside.
 */
type Pass = Omit<Ev, 'type' | 'player'>;
const passes = (player: number, list: Pass[]): Ev[] =>
  list.map((p) => ({ player, type: 'Pass', outcome: 'Complete', ...p }));
const at = (x: number, y: number, endX: number, endY: number) => ({ x, y, endX, endY });

const P1 = passes(1, [
  // Cross 1, completed, and an entry into the box (x 95 to 110). It starts past x 80.
  { id: 1, ...at(95, 75, 110, 40), cross: true },
  // Cross 2, not completed.
  { id: 2, ...at(95, 5, 108, 40), cross: true, outcome: 'Incomplete' },
  // Cross 3: a 'Recovery' pass is open play.
  { id: 3, ...at(100, 70, 112, 40), cross: true, passType: 'Recovery', outcome: 'Incomplete' },
  // Cross 4, completed, and cut-back 1. It starts inside the box, so it is not an entry.
  { id: 4, ...at(116, 60, 110, 42), cross: true, cutBack: true, match: 2 },
  // Cut-back 2: flagged as a cut-back only, not completed.
  { id: 5, ...at(115, 25, 108, 40), cutBack: true, outcome: 'Incomplete', match: 2 },
  // Set pieces count for nothing, though each is completed into the box.
  { id: 6, ...at(120, 80, 110, 40), cross: true, passType: 'Corner' },
  { id: 7, ...at(70, 70, 110, 40), cross: true, passType: 'Free Kick', match: 2 },
  { id: 8, ...at(70, 80, 110, 40), cross: true, passType: 'Throw-in' },
  // An injury clearance is not an attempt.
  { id: 9, ...at(95, 75, 110, 40), cross: true, outcome: 'Injury Clearance' },
]);

const P2 = passes(2, [
  // Switch 1.
  { id: 21, ...at(50, 10, 60, 60), switchPlay: true },
  // Not completed.
  { id: 22, ...at(50, 70, 60, 20), switchPlay: true, outcome: 'Incomplete' },
  // A goal kick.
  { id: 23, ...at(5, 40, 40, 70), switchPlay: true, passType: 'Goal Kick' },
  // A switch that is also a cross: a cross, a box entry and final third entry 1, but not a switch.
  { id: 24, ...at(70, 5, 105, 50), switchPlay: true, cross: true },
  // Box entry 2: starts just outside, ends on the corner of the box.
  { id: 25, ...at(101.9, 40, 102, 18), match: 2 },
  // Starts on the box edge, so it is already inside.
  { id: 26, ...at(102, 40, 110, 40), match: 2 },
  // Ends just wide of the box.
  { id: 27, ...at(100, 40, 102, 17.9), match: 2 },
  // Final third entry 2: from just short of the line to on it.
  { id: 28, ...at(79.9, 40, 80, 40), match: 2 },
  // Starts on the line, so it is already in the final third.
  { id: 29, ...at(80, 40, 90, 40), match: 2 },
  // Not completed.
  { id: 30, ...at(70, 40, 85, 40), outcome: 'Incomplete' },
  // A corner from outside the box by the geometry: left out as a set piece.
  { id: 31, ...at(120, 0, 110, 40), passType: 'Corner' },
  // No end point.
  { id: 32, x: 70, y: 40 },
]);

const IDS = [
  'crosses',
  'cross_accuracy_pct',
  'cut_backs',
  'switches',
  'passes_into_box',
  'passes_into_final_third',
] as const;

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [
      { id: 1, date: '2020-01-01' },
      { id: 2, date: '2020-01-08' },
    ],
    appearances: [1, 2].flatMap((match) => [
      { player: 1, match, minutes: 90, spells: [['FB', 90]] as [string, number][] },
      { player: 2, match, minutes: 90, spells: [['DM_CM', 90]] as [string, number][] },
    ]),
  });
  await addEvents(duck, [...P1, ...P2]);
  await applyPlayerMetrics(duck.conn, { ...defaultPlayerMetricConfig(), minMinutesLeague: 10 });
});
afterAll(() => duck.close());

async function totals(player: number): Promise<Record<string, number | null>> {
  const found = await q<{ metric_id: string; total: number | null }>(
    duck,
    `SELECT metric_id, total FROM player_season_metric WHERE player_id = ${player}
     AND metric_id IN (${IDS.map((id) => `'${id}'`).join(', ')})`,
  );
  return Object.fromEntries(found.map((r) => [r.metric_id, r.total]));
}

describe('crossing and entry passes', () => {
  it('counts a full-back: open-play crosses and cut-backs, nothing from set pieces', async () => {
    expect(await totals(1)).toEqual({
      crosses: 4,
      cross_accuracy_pct: 50,
      cut_backs: 2,
      switches: 0,
      passes_into_box: 1,
      passes_into_final_third: 0,
    });
  });

  it('counts a midfielder: switches that are not crosses, and entries from outside the zone', async () => {
    expect(await totals(2)).toEqual({
      crosses: 1,
      cross_accuracy_pct: 100,
      cut_backs: 0,
      switches: 1,
      passes_into_box: 2,
      passes_into_final_third: 2,
    });
  });

  it('has per-match rows that add up to the season totals', async () => {
    const summed = await q<{ player_id: number; metric_id: string; total: number }>(
      duck,
      `SELECT player_id, metric_id, sum(total) AS total FROM player_match_metric
       WHERE metric_id IN (${IDS.map((id) => `'${id}'`).join(', ')})
       GROUP BY player_id, metric_id`,
    );
    // Rates have no per-match rows, and a player with no such action has none either.
    expect(
      Object.fromEntries(summed.map((r) => [`${r.player_id} ${r.metric_id}`, r.total])),
    ).toEqual({
      '1 crosses': 4,
      '1 cut_backs': 2,
      '1 passes_into_box': 1,
      '2 crosses': 1,
      '2 switches': 1,
      '2 passes_into_box': 2,
      '2 passes_into_final_third': 2,
    });
  });
});
