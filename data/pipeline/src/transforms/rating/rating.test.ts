import { afterAll, describe, expect, it } from 'vitest';
import { RATING_GROUPS, ratingMetricIds } from '../../../../../packages/shared/src/ratings.ts';
import type { Duck } from '../../build/duck.ts';
import { defaultPlayerMetricConfig } from '../player/config.ts';
import { addCompetition, addEvents, newDb, q } from '../player/test-support.ts';
import { applyRatings } from './apply.ts';
import type { RatingOptions } from './apply.ts';
import { midfieldGroup, ratingsIdOf } from './midfield.ts';
import type { MidfieldExport } from './midfield.ts';

const open: Duck[] = [];
afterAll(() => open.forEach((d) => d.close()));

/** Invented players only. A pool of two is enough for a percentile here. */
const SMALL = { ...defaultPlayerMetricConfig(), minPoolSize: 2 };

/** Splits on height alone: the other spreads are too wide to matter. 6 at 40, 8 at 60. */
const SPLIT: MidfieldExport = {
  midfield_id: 'midfield-test',
  measures: ['height', 'defend_share', 'create_share', 'final_third_share'],
  mean: [0, 0, 0, 0],
  sd: [1, 1e9, 1e9, 1e9],
  centroids: { MID6: [40, 0, 0, 0], MID8: [60, 0, 0, 0] },
};

const METRICS = [...new Set(RATING_GROUPS.flatMap(ratingMetricIds))];
const RATES = ['aerial_win_pct', 'tackle_win_pct', 'pass_completion_pct'];

interface Invented {
  id: number;
  group: 'CB' | 'DM_CM';
  minutes?: number;
  /** Every per-90 is this, a rate is ten times it, and times dribbled past is ten minus it. */
  level?: number;
  values?: Record<string, number>;
  attempts?: Record<string, number>;
}

async function seed(players: Invented[]): Promise<Duck> {
  const duck = await newDb();
  open.push(duck);
  await addCompetition(duck, { matches: [{ id: 1, date: '2020-01-01' }], appearances: [] });
  for (const p of players) {
    const minutes = p.minutes ?? 1000;
    const level = p.level ?? 1;
    await duck.conn.run(
      `INSERT INTO player_season VALUES ('1_1', ${p.id}, 10, ${minutes}, 10, '${p.group}', NULL, NULL, NULL)`,
    );
    const metrics = METRICS.map((m) => {
      const rate = RATES.includes(m);
      const v = p.values?.[m] ?? (rate ? level * 10 : m === 'dribbled_past' ? 10 - level : level);
      // As in the player transform: no per-90 under the minutes bar.
      const per90 = rate || minutes < 900 ? 'NULL' : v;
      return `('1_1', ${p.id}, '${m}', ${v}, ${per90}, NULL, 0)`;
    });
    await duck.conn.run(`INSERT INTO player_season_metric VALUES ${metrics.join(',')}`);
    const attempts = { aerial_duels: 20, tackles: 20, passes_attempted: 200, ...p.attempts };
    const counts = Object.entries(attempts).map(
      ([m, n]) => `('1_1', 1, ${p.id}, '${m}', ${minutes}, ${n})`,
    );
    await duck.conn.run(`INSERT INTO player_match_metric VALUES ${counts.join(',')}`);
  }
  return duck;
}

/** One located action per midfielder at x = height, so the split above can place them. */
async function addStyle(duck: Duck, heights: Record<number, number>): Promise<void> {
  await addEvents(
    duck,
    Object.entries(heights).map(([id, x]) => ({
      id: Number(id),
      player: Number(id),
      type: 'Pass',
      x,
      y: 40,
    })),
  );
  const completed = Object.keys(heights).map(
    (id) => `('1_1', 1, ${id}, 'passes_completed', 1000, 10)`,
  );
  await duck.conn.run(`INSERT INTO player_match_metric VALUES ${completed.join(',')}`);
}

interface Row {
  player_id: number;
  rating_group: string;
  is_primary: boolean;
  between_roles: boolean;
  score: number;
  defending: number | null;
  on_ball: number | null;
  rank: number;
  pool_size: number;
}

async function rate(duck: Duck, options: RatingOptions = { config: SMALL }): Promise<Row[]> {
  await applyRatings(duck.conn, options);
  return q<Row>(duck, 'SELECT * FROM player_rating ORDER BY rating_group, player_id');
}

const percentiles = async (duck: Duck, player: number, group = 'CB') =>
  Object.fromEntries(
    (
      await q<{ metric_id: string; percentile: number | null }>(
        duck,
        `SELECT metric_id, percentile FROM player_rating_metric
         WHERE player_id = ${player} AND rating_group = '${group}'`,
      )
    ).map((r) => [r.metric_id, r.percentile]),
  );

/** Four centre-backs level on everything but interceptions (1 to 4) and forward passes (4 to 1). */
const four = (): Invented[] =>
  [1, 2, 3, 4].map((id) => ({
    id,
    group: 'CB',
    values: { interceptions: id, progressive_passes: 5 - id },
  }));

describe('the rating score', () => {
  it('weights the percentiles of each part and adds the parts by share', async () => {
    const duck = await seed(four());
    const rows = await rate(duck);
    const p = await percentiles(duck, 4);
    expect(p['interceptions']).toBeCloseTo(87.5, 9);
    expect(p['progressive_passes']).toBeCloseTo(12.5, 9);
    expect(p['blocks']).toBeCloseTo(50, 9);
    const best = rows.find((r) => r.player_id === 4);
    // Defending (4 x 87.5 + 16 x 50) / 20, on the ball (4 x 12.5 + 1 x 50) / 5.
    expect(best?.defending).toBeCloseTo(57.5, 9);
    expect(best?.on_ball).toBeCloseTo(20, 9);
    expect(best?.score).toBeCloseTo(0.8 * 57.5 + 0.2 * 20, 9);
    expect(best).toMatchObject({ is_primary: true, between_roles: false, pool_size: 4 });
    const weights = await q(
      duck,
      `SELECT weight FROM player_rating_metric WHERE player_id = 4 AND metric_id = 'interceptions'`,
    );
    expect(weights).toEqual([{ weight: 4 }]);
  });

  it('leaves out a rate with too few attempts and shares its weight among the rest', async () => {
    const players = four();
    players[3]!.attempts = { aerial_duels: 19 };
    const duck = await seed(players);
    const rows = await rate(duck);
    expect((await percentiles(duck, 4))['aerial_win_pct']).toBeNull();
    // The other three are level on it: (0 + 0.5 x 3) / 3.
    expect((await percentiles(duck, 1))['aerial_win_pct']).toBeCloseTo(50, 9);
    expect(rows.find((r) => r.player_id === 4)?.defending).toBeCloseTo(
      (4 * 87.5 + 13 * 50) / 17,
      9,
    );
  });

  it('ranks fewer times dribbled past higher', async () => {
    const players = four();
    players.forEach((p) => (p.values!['dribbled_past'] = p.id));
    const duck = await seed(players);
    await rate(duck);
    expect((await percentiles(duck, 1))['dribbled_past']).toBeCloseTo(87.5, 9);
    expect((await percentiles(duck, 4))['dribbled_past']).toBeCloseTo(12.5, 9);
  });

  it('breaks a tie by minutes, then by the lower player id', async () => {
    const duck = await seed([
      { id: 1, group: 'CB', minutes: 1000 },
      { id: 2, group: 'CB', minutes: 2000 },
      { id: 3, group: 'CB', minutes: 1000 },
    ]);
    const rows = await rate(duck);
    expect(new Set(rows.map((r) => r.score)).size).toBe(1);
    expect(rows.map((r) => [r.player_id, r.rank])).toEqual([
      [1, 2],
      [2, 1],
      [3, 3],
    ]);
  });

  it('rates nobody in a pool under 20', async () => {
    const duck = await seed(four());
    expect(await rate(duck, {})).toEqual([]);
    expect(await q(duck, 'SELECT * FROM player_rating_metric')).toEqual([]);
  });

  it('gives a player under 900 minutes no rating and no place in the pool', async () => {
    const duck = await seed([...four(), { id: 5, group: 'CB', minutes: 899, level: 9 }]);
    const rows = await rate(duck);
    expect(rows.map((r) => r.player_id)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => r.pool_size === 4)).toBe(true);
    expect((await percentiles(duck, 4))['interceptions']).toBeCloseTo(87.5, 9);
  });

  it('gives the same rows when run again', async () => {
    const duck = await seed(four());
    expect(await rate(duck)).toEqual(await rate(duck));
  });
});

/** Two clear sixes (levels 1 and 3), two clear eights (4 and 5) and one between them (2). */
const midfield = (): Invented[] =>
  (
    [
      [1, 1],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 2],
    ] as const
  ).map(([id, level]) => ({ id, group: 'DM_CM', level }));
const HEIGHTS = { 1: 40, 2: 40, 3: 60, 4: 60, 5: 49 };

describe('midfield groups', () => {
  it('ranks a player between roles in both pools without counting them in the other', async () => {
    const duck = await seed(midfield());
    await addStyle(duck, HEIGHTS);
    const rows = await rate(duck, { config: SMALL, midfield: SPLIT });
    const of = (id: number, group: string) =>
      rows.find((r) => r.player_id === id && r.rating_group === group);

    expect(of(5, 'MID6')).toMatchObject({
      is_primary: true,
      between_roles: true,
      rank: 2,
      pool_size: 3,
      defending: null,
      on_ball: null,
    });
    expect(of(5, 'MID6')?.score).toBeCloseTo(50, 9);
    // Below both eights: (0 + 0.5) / 3.
    expect(of(5, 'MID8')).toMatchObject({
      is_primary: false,
      between_roles: true,
      rank: 3,
      pool_size: 3,
    });
    expect(of(5, 'MID8')?.score).toBeCloseTo(100 / 6, 9);
    // The eights are compared with each other only.
    expect(of(3, 'MID8')).toMatchObject({ rank: 2, pool_size: 2 });
    expect(of(3, 'MID8')?.score).toBeCloseTo(25, 9);
    expect(of(4, 'MID8')?.score).toBeCloseTo(75, 9);
    expect(rows).toHaveLength(6);
  });

  it('measures how midfielders play but rates none without the fitted split', async () => {
    const duck = await seed([...midfield(), ...four().map((p) => ({ ...p, id: p.id + 10 }))]);
    await addStyle(duck, HEIGHTS);
    const rows = await rate(duck);
    expect(new Set(rows.map((r) => r.rating_group))).toEqual(new Set(['CB']));
    expect(await q(duck, 'SELECT player_id FROM midfield_style')).toHaveLength(5);
  });

  it('reads height and the three shares from every located action but receipts', async () => {
    const duck = await seed([{ id: 1, group: 'DM_CM' }]);
    const at = (id: number, type: string, x: number | null) => ({ id, player: 1, type, x, y: 40 });
    await addEvents(duck, [
      at(1, 'Pass', 20),
      at(2, 'Duel', 30),
      at(3, 'Pressure', 40),
      at(4, 'Dribbled Past', 50),
      at(5, 'Shot', 110),
      at(6, 'Carry', 50),
      at(7, 'Ball Receipt*', 110),
      at(8, 'Interception', null),
    ]);
    await duck.conn.run(
      `INSERT INTO player_match_metric VALUES ('1_1', 1, 1, 'key_passes', 1000, 2),
        ('1_1', 1, 1, 'passes_into_box', 1000, 1), ('1_1', 1, 1, 'box_touches', 1000, 3),
        ('1_1', 1, 1, 'passes_into_final_third', 1000, 4), ('1_1', 1, 1, 'passes_completed', 1000, 16)`,
    );
    await applyRatings(duck.conn, { config: SMALL });
    const [style] = await q<Record<string, number>>(duck, 'SELECT * FROM midfield_style');
    expect(style?.['height']).toBeCloseTo((20 + 30 + 40 + 50 + 110 + 50) / 6, 9);
    expect(style?.['defend_share']).toBeCloseTo(3 / 6, 9);
    expect(style?.['create_share']).toBeCloseTo((2 + 1 + 1 + 3) / 6, 9);
    expect(style?.['final_third_share']).toBeCloseTo(4 / 16, 9);
  });

  it('takes the nearer centroid and calls it between roles from a ratio of 0.75', () => {
    expect(midfieldGroup([40, 0, 0, 0], SPLIT)).toEqual({ group: 'MID6', betweenRoles: false });
    expect(midfieldGroup([58, 0, 0, 0], SPLIT)).toEqual({ group: 'MID8', betweenRoles: false });
    // 15 against 20 yards is exactly 0.75 with these two centroids.
    const wide = { ...SPLIT, centroids: { MID6: [40, 0, 0, 0], MID8: [75, 0, 0, 0] } };
    expect(midfieldGroup([55, 0, 0, 0], wide)).toEqual({ group: 'MID6', betweenRoles: true });
    expect(midfieldGroup([54, 0, 0, 0], wide)).toEqual({ group: 'MID6', betweenRoles: false });
  });

  it('names the content of a rating build by its weights and split', () => {
    expect(ratingsIdOf(SPLIT)).toMatch(/^ratings-[0-9a-f]{8}$/);
    expect(ratingsIdOf(SPLIT)).not.toBe(ratingsIdOf(undefined));
    expect(ratingsIdOf(SPLIT)).not.toBe(ratingsIdOf({ ...SPLIT, midfield_id: 'midfield-other' }));
  });
});
