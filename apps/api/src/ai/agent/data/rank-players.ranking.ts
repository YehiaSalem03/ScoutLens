/** How each metric of `rank_players` is read, and the order the players come out in. */
import { metricById, type MetricDef } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { inSentence } from './figures';
import type { GroupRating } from './rank-players.pool';
import type { RankOrder } from './rank-players.query';
import type { PlayerRow } from './resolve';

export interface MetricRow {
  player_id: number;
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
}

type MetricsOf = (playerId: number, metricId: string) => MetricRow | undefined;

const EXTRA_LABELS: Record<string, string> = {
  goals: 'goals (penalties included)',
  goals_minus_xg: 'non-penalty goals minus xG',
};

/** How one metric is read, worded and ordered. */
function reader(id: string, seasonTotals: boolean, metrics: MetricsOf, goals: Map<number, number>) {
  const def: MetricDef | undefined = metricById(id);
  const label = def ? inSentence(def.label) : (EXTRA_LABELS[id] ?? id);
  const lower = def?.polarity === 'lower_better';
  const rate = def?.kind === 'rate';
  const value = (playerId: number): number | null => {
    if (id === 'goals') return goals.get(playerId) ?? 0;
    if (id === 'goals_minus_xg') {
      const g = metrics(playerId, 'np_goals')?.total;
      const x = metrics(playerId, 'npxg')?.total;
      return g === null || g === undefined || x === null || x === undefined ? null : g - x;
    }
    const m = metrics(playerId, id);
    if (!m) return null;
    // A percentage from a handful of attempts is noise: only those the pipeline ranked count.
    if (rate) return m.percentile === null ? null : m.total;
    return seasonTotals ? m.total : m.per90;
  };
  return { id, def, label, lower, rate, value };
}

export type Reader = ReturnType<typeof reader>;

/** The stored figures behind the asked metrics, and a reader for each metric. */
export async function readStats(db: Db, comp: string, ids: string[], order: RankOrder) {
  const wanted = [
    ...new Set([...ids, ...(ids.includes('goals_minus_xg') ? ['np_goals', 'npxg'] : [])]),
  ];
  const metricRows =
    wanted.length === 0
      ? []
      : await db.all<MetricRow>(
          `SELECT player_id::INTEGER AS player_id, metric_id, total, per90, percentile
           FROM player_season_metric
           WHERE comp_season = ? AND metric_id IN (${wanted.map(() => '?').join(', ')})`,
          [comp, ...wanted],
        );
  const byKey = new Map(metricRows.map((m) => [`${m.player_id}|${m.metric_id}`, m]));
  const metrics: MetricsOf = (player, id) => byKey.get(`${player}|${id}`);
  const goals = ids.includes('goals') ? await readGoals(db, comp) : new Map<number, number>();
  const readers = ids.map((id) => reader(id, order === 'season_total', metrics, goals));
  return { readers, metrics };
}

export type Stats = Awaited<ReturnType<typeof readStats>>;

async function readGoals(db: Db, comp: string): Promise<Map<number, number>> {
  const rows = await db.all<{ player_id: number; goals: number }>(
    `SELECT s.player_id::INTEGER AS player_id, count(*)::INTEGER AS goals
     FROM shots s
     JOIN matches m ON m.match_id = s.match_id
     LEFT JOIN events e ON e.event_id = s.event_id
     WHERE m.comp_season = ? AND s.is_goal AND coalesce(e.period, 1) <= 4
     GROUP BY s.player_id`,
    [comp],
  );
  return new Map(rows.map((r) => [r.player_id, r.goals]));
}

/** Share of the other players each one beats on each metric, from the values themselves. */
export function weakestStandings(columns: Array<{ values: number[]; lower: boolean }>): Array<{
  weakest: number;
  mean: number;
}> {
  const n = columns[0]?.values.length ?? 0;
  const standings = columns.map(({ values, lower }) => {
    const signed = values.map((v) => (lower ? -v : v));
    return signed.map((v) => {
      const worse = signed.filter((o) => o < v).length;
      const tied = signed.filter((o) => o === v).length - 1;
      return n > 1 ? (worse + tied / 2) / (n - 1) : 1;
    });
  });
  return Array.from({ length: n }, (_, i) => {
    const own = standings.map((s) => s[i] as number);
    return { weakest: Math.min(...own), mean: own.reduce((a, b) => a + b, 0) / own.length };
  });
}

export function sortByRating(pool: PlayerRow[], ratings: Map<number, GroupRating>): PlayerRow[] {
  const score = (p: PlayerRow) => ratings.get(p.player_id)!.score;
  return [...pool].sort(
    (a, b) => score(b) - score(a) || b.minutes - a.minutes || a.player_id - b.player_id,
  );
}

export function sortPool(
  pool: PlayerRow[],
  readers: Reader[],
  order: RankOrder,
  similarity: Map<number, number>,
): PlayerRow[] {
  let score: (p: PlayerRow, i: number) => number[];
  if (order === 'minutes') score = (p) => [p.minutes];
  else if (readers.length === 0) score = (p) => [similarity.get(p.player_id) ?? 0];
  else if (readers.length === 1) {
    const [r] = readers as [Reader];
    score = (p) => [(r.lower ? -1 : 1) * (r.value(p.player_id) as number), p.minutes];
  } else {
    const standings = weakestStandings(
      readers.map((r) => ({
        values: pool.map((p) => r.value(p.player_id) as number),
        lower: r.lower,
      })),
    );
    score = (p, i) => [standings[i]!.weakest, standings[i]!.mean, p.minutes];
  }
  return pool
    .map((p, i) => ({ p, s: score(p, i) }))
    .sort((a, b) => {
      for (let i = 0; i < a.s.length; i++) {
        const d = (b.s[i] as number) - (a.s[i] as number);
        if (d !== 0) return d;
      }
      return a.p.player_id - b.p.player_id;
    })
    .map((x) => x.p);
}

export function describeOrder(readers: Reader[], order: RankOrder): string {
  if (order === 'minutes') return 'most minutes first';
  if (order === 'position_rating') return 'highest position rating first';
  if (readers.length === 0) return 'most similar first';
  if (readers.length > 1)
    return "by each player's weakest of these metrics, so the first names are good at all of them";
  const [r] = readers as [Reader];
  const best = r.lower ? 'fewest first' : 'highest first';
  if (!r.def) return `${best}, season total`;
  if (r.rate) return `${best}, percentage`;
  return `${best}, ${order === 'season_total' ? 'season total' : 'per 90'}`;
}
