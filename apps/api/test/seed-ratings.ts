/**
 * The chat's seeded database plus invented centre-backs and midfielders with position ratings.
 *
 * Why seeded rows: no player of the synthetic fixture reaches the minutes bar, so it rates nobody.
 * The rows are written as the pipeline writes them. Each player's percentile among the whole position
 * group (WIDE) differs from the one in the rating pool (POOL), so a test can tell which one it got.
 */
import { DuckDBInstance } from '@duckdb/node-api';
import { ratingMetricIds, RATINGS, type RatingGroupId } from '@scoutlens/shared';
import { createAnalystDb } from './seed-db';

export const WIDE = 40;
export const POOL = 70;

/** Primary members of each pool, the sizes the ranks are read against. */
export const POOLS: Record<RatingGroupId, number> = { CB: 3, MID6: 4, MID8: 3 };

interface Rated {
  id: number;
  name: string;
  team: number;
  /** The primary group; null for a midfielder under the minutes bar. */
  group: RatingGroupId;
  minutes?: number;
  score?: number;
  rank?: number;
  /** A second row in the other midfield group, for a player between roles. */
  also?: { score: number; rank: number };
  /** The percentile among all players of the position, which orders the equal average. */
  wide?: number;
}

export const RATED: readonly Rated[] = [
  { id: 201, name: 'Cole Stopper', team: 11, group: 'CB', score: 80, rank: 1, wide: 30 },
  { id: 202, name: 'Dan Passer', team: 11, group: 'CB', score: 60, rank: 3, wide: 90 },
  { id: 203, name: 'Own Centre', team: 10, group: 'CB', score: 70, rank: 2 },
  { id: 301, name: 'Six One', team: 11, group: 'MID6', score: 90, rank: 1 },
  { id: 303, name: 'Six Two', team: 11, group: 'MID6', score: 75, rank: 2 },
  {
    id: 304,
    name: 'Mixed Mo',
    team: 11,
    group: 'MID6',
    score: 65,
    rank: 3,
    also: { score: 55, rank: 3 },
  },
  { id: 305, name: 'Own Six', team: 10, group: 'MID6', score: 60, rank: 4 },
  { id: 302, name: 'Eight One', team: 11, group: 'MID8', score: 85, rank: 1 },
  { id: 307, name: 'Eight Two', team: 11, group: 'MID8', score: 50, rank: 3 },
  { id: 308, name: 'Own Eight', team: 10, group: 'MID8', score: 70, rank: 2 },
  { id: 306, name: 'Short Season', team: 11, group: 'MID6', minutes: 400 },
];

export async function createRatingsDb(): Promise<string> {
  const path = await createAnalystDb();
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  const comp = `'9001_1'`;
  try {
    for (const p of RATED) {
      const position = RATINGS[p.group].positionGroup;
      const minutes = p.minutes ?? 2000;
      await conn.run(`INSERT INTO players (player_id, name) VALUES (${p.id}, '${p.name}')`);
      await conn.run(
        `INSERT INTO player_season VALUES (${comp}, ${p.id}, ${p.team}, ${minutes}, 20, '${position}', 25, NULL, NULL)`,
      );
      const groups: RatingGroupId[] = position === 'CB' ? ['CB'] : ['MID6', 'MID8'];
      const metrics = [...new Set(groups.flatMap(ratingMetricIds))];
      for (const metric of metrics) {
        await conn.run(
          `INSERT INTO player_season_metric VALUES (${comp}, ${p.id}, '${metric}', 20, 1, ${p.wide ?? WIDE}, 90)`,
        );
        await conn.run(
          `INSERT INTO player_season_shrunk (comp_season, player_id, metric_id, shrunk, lo, hi, pct, pct_lo, pct_hi)
           VALUES (${comp}, ${p.id}, '${metric}', 1, 0.8, 1.2, ${WIDE}, 30, 50)`,
        );
      }
      if (p.score === undefined) continue;
      const other: RatingGroupId = p.group === 'MID6' ? 'MID8' : 'MID6';
      const rows = [
        { group: p.group, primary: true, score: p.score, rank: p.rank!, size: POOLS[p.group] },
        ...(p.also ? [{ group: other, primary: false, ...p.also, size: POOLS[other] + 1 }] : []),
      ];
      for (const r of rows) {
        const parts = r.group === 'CB' ? `${r.score + 5}, ${r.score - 20}` : 'NULL, NULL';
        await conn.run(
          `INSERT INTO player_rating VALUES (${comp}, ${p.id}, '${r.group}', ${r.primary}, ${Boolean(p.also)}, ${r.score}, ${parts}, ${r.rank}, ${r.size})`,
        );
        for (const part of RATINGS[r.group].parts)
          for (const w of part.weights)
            await conn.run(
              `INSERT INTO player_rating_metric VALUES (${comp}, ${p.id}, '${r.group}', '${w.metric_id}', ${w.weight}, ${POOL})`,
            );
      }
    }
    // Team 10 is weak at both rated positions, so its card suggests targets for them.
    await conn.run(
      `INSERT INTO position_strength VALUES (${comp}, 10, 'CB', 20, 3000), (${comp}, 10, 'DM_CM', 15, 4000)`,
    );
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}
