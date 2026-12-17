/**
 * player_season_shrunk: an empirical-Bayes estimate and 80% interval for every player with enough
 * minutes to say anything, including those under the 900-minute per-90 bar.
 *
 * Design position: the priors are fitted in Python (data/ml/ml/shrinkage) and committed as small
 * JSON; this file only applies them, so `data:build` needs no Python. The raw per-90 and percentile
 * columns are untouched: a shrunk value is a second, labelled estimate, never a silent replacement.
 * The percentile of the shrunk value (and of the interval ends) is read against the SAME pool of
 * eligible players the raw percentile uses, so the two are comparable on one bar.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import type { GroupPrior, MetricPrior, ShrinkagePriors } from '../../apply-models/shrinkage.ts';
import { rows } from '../../build/duck.ts';
import { betaQuantile, gammaQuantile, normalQuantile } from './stats-math.ts';

export interface Posterior {
  mean: number;
  lo: number;
  hi: number;
  /** Posterior sd of the rate (per 90, or percentage points for a rate metric). */
  sd: number;
  /** Variance of one 90 minutes of play around the rate: the sampling noise a future stretch adds. NULL for rates. */
  unitVar: number | null;
}

export interface PosteriorInput {
  /** Per-90 total (count or sum), or null for a rate metric. */
  y?: number;
  /** Exposure in 90-minute units. */
  e?: number;
  /** Successes and attempts, for a rate metric. */
  k?: number;
  n?: number;
  /** Observed rate and its sampling variance, for the normal family. */
  r?: number;
  s2?: number;
}

const need = (v: number | undefined, name: string): number => {
  if (v === undefined) throw new Error(`shrinkage: missing ${name}`);
  return v;
};

/** The posterior of one player-metric under the family's prior; mirrors ml/shrinkage/core.py. */
export function posterior(
  family: MetricPrior['family'],
  g: GroupPrior,
  x: PosteriorInput,
  level: number,
): Posterior {
  const tail = (1 - level) / 2;
  if (family === 'gamma') {
    const phi = need(g.phi, 'phi');
    const a = need(g.alpha, 'alpha') + need(x.y, 'y') / phi;
    const b = need(g.beta, 'beta') + need(x.e, 'e');
    const mean = (a / b) * phi;
    return {
      mean,
      lo: (gammaQuantile(tail, a) / b) * phi,
      hi: (gammaQuantile(1 - tail, a) / b) * phi,
      sd: (Math.sqrt(a) / b) * phi,
      unitVar: phi * mean,
    };
  }
  if (family === 'beta') {
    const deff = need(g.deff, 'deff');
    const k = need(x.k, 'k') / deff;
    const n = need(x.n, 'n') / deff;
    const a = need(g.a, 'a') + k;
    const b = need(g.b, 'b') + n - k;
    return {
      mean: (100 * a) / (a + b),
      lo: 100 * betaQuantile(tail, a, b),
      hi: 100 * betaQuantile(1 - tail, a, b),
      sd: 100 * Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1))),
      unitVar: null,
    };
  }
  const s2 = Math.max(need(x.s2, 's2'), 1e-9);
  const tau2 = need(g.tau2, 'tau2');
  const w = tau2 / (tau2 + s2);
  const mu = need(g.mu, 'mu');
  const mean = mu + w * (need(x.r, 'r') - mu);
  const sd = Math.sqrt(w * s2);
  const z = normalQuantile(1 - tail);
  // A one-90 outcome has the variance the rate's sampling variance would be at E = 1.
  return {
    mean,
    lo: mean - z * sd,
    hi: mean + z * sd,
    sd,
    unitVar: x.e === undefined ? null : s2 * x.e,
  };
}

/** Percentile of x in a sorted pool, in the "high is good" direction (same formula as the raw percentile). */
export function poolPercentile(
  pool: Float64Array,
  x: number,
  polarity: string,
  minPoolSize: number,
): number | null {
  const n = pool.length;
  if (n < minPoolSize) return null;
  const lower = lowerBound(pool, x);
  const upper = upperBound(pool, x);
  const ties = upper - lower;
  const below = polarity === 'lower_better' ? n - upper : lower;
  return ((below + 0.5 * ties) / n) * 100;
}

function lowerBound(a: Float64Array, x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((a[mid] as number) < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(a: Float64Array, x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((a[mid] as number) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface MetricRow {
  comp_season: string;
  player_id: number;
  metric_id: string;
  position_group: string;
  kind: string;
  polarity: string;
  minutes: number;
  total: number | null;
  t_num: number | null;
  t_den: number | null;
}

const num = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? 'NULL' : String(v);

const CHUNK = 500;

export interface ShrinkageOptions {
  /** Players below this many minutes get no estimate. */
  minMinutes: number;
  /** Smallest pool a percentile is published for. */
  minPoolSize: number;
}

/**
 * Fills player_season_shrunk from the `_metric` and `_match_totals` temp tables. Returns the number
 * of rows written.
 */
export async function applyShrinkage(
  conn: DuckDBConnection,
  priors: ShrinkagePriors,
  opts: ShrinkageOptions,
): Promise<number> {
  const ids = Object.keys(priors.metrics);
  if (ids.length === 0) return 0;
  const idList = ids.map((i) => `'${i}'`).join(', ');
  const normalIds = ids.filter((i) => priors.metrics[i]?.family === 'normal');

  const metricRows = await rows<MetricRow>(
    conn,
    `SELECT comp_season, player_id, metric_id, position_group, kind, polarity,
            minutes::DOUBLE AS minutes, total::DOUBLE AS total, t_num::DOUBLE AS t_num, t_den::DOUBLE AS t_den
     FROM _metric
     WHERE applicable AND position_group IS NOT NULL AND minutes >= ${opts.minMinutes}
       AND metric_id IN (${idList})`,
  );
  if (metricRows.length === 0) return 0;

  // The pool each percentile is read against: the eligible players the raw percentile ranks.
  const poolRows = await rows<{
    comp_season: string;
    position_group: string;
    metric_id: string;
    v: number;
  }>(
    conn,
    `SELECT comp_season, position_group, metric_id, v::DOUBLE AS v
     FROM _metric WHERE v IS NOT NULL AND applicable AND position_group IS NOT NULL AND metric_id IN (${idList})`,
  );
  const poolLists = new Map<string, number[]>();
  for (const r of poolRows) {
    const key = `${r.comp_season}|${r.position_group}|${r.metric_id}`;
    const list = poolLists.get(key);
    if (list) list.push(r.v);
    else poolLists.set(key, [r.v]);
  }
  const pools = new Map<string, Float64Array>();
  for (const [key, list] of poolLists) pools.set(key, Float64Array.from(list).sort());

  // Sampling variance of a signed rate, from the player's own match-to-match spread.
  const variance = new Map<string, { s2: number; e: number }>();
  if (normalIds.length > 0) {
    const nl = normalIds.map((i) => `'${i}'`).join(', ');
    const ss = await rows<{
      comp_season: string;
      player_id: number;
      metric_id: string;
      n: number;
      e: number;
      ss: number;
    }>(
      conn,
      `WITH pm AS (
         SELECT m.comp_season, p.player_id, p.match_id, p.minutes / 90.0 AS e
         FROM player_match p JOIN matches m ON m.match_id = p.match_id WHERE p.minutes > 0
       ), ex AS (
         SELECT comp_season, player_id, sum(e) AS ee, sum(e * e) AS e2, count(*) AS n FROM pm GROUP BY comp_season, player_id
       ), tt AS (
         SELECT metric_id, comp_season, player_id, sum(total) AS t FROM _match_totals
         WHERE metric_id IN (${nl}) GROUP BY metric_id, comp_season, player_id
       ), dev AS (
         SELECT t.metric_id, t.comp_season, t.player_id,
                sum(power(t.total - (tt.t / ex.ee) * pm.e, 2) - power((tt.t / ex.ee) * pm.e, 2)) AS d
         FROM _match_totals t
         JOIN pm ON pm.comp_season = t.comp_season AND pm.player_id = t.player_id AND pm.match_id = t.match_id
         JOIN tt ON tt.metric_id = t.metric_id AND tt.comp_season = t.comp_season AND tt.player_id = t.player_id
         JOIN ex ON ex.comp_season = t.comp_season AND ex.player_id = t.player_id
         WHERE t.metric_id IN (${nl}) GROUP BY t.metric_id, t.comp_season, t.player_id
       )
       SELECT tt.metric_id, tt.comp_season, tt.player_id, ex.n::DOUBLE AS n, ex.ee::DOUBLE AS e,
              (COALESCE(dev.d, 0) + power(tt.t / ex.ee, 2) * ex.e2)::DOUBLE AS ss
       FROM tt JOIN ex ON ex.comp_season = tt.comp_season AND ex.player_id = tt.player_id
       LEFT JOIN dev ON dev.metric_id = tt.metric_id AND dev.comp_season = tt.comp_season AND dev.player_id = tt.player_id`,
    );
    for (const r of ss) {
      variance.set(`${r.comp_season}|${r.player_id}|${r.metric_id}`, {
        s2: ((r.n / Math.max(r.n - 1, 1)) * r.ss) / (r.e * r.e),
        e: r.e,
      });
    }
  }

  const out: string[] = [];
  for (const r of metricRows) {
    const prior = priors.metrics[r.metric_id];
    const g = prior?.groups[r.position_group];
    if (!prior || !g) continue;
    const e = r.minutes / 90;
    let post: Posterior;
    if (prior.family === 'beta') {
      if (r.t_den === null || r.t_den <= 0) continue;
      post = posterior('beta', g, { k: Math.min(r.t_num ?? 0, r.t_den), n: r.t_den }, priors.level);
    } else if (prior.family === 'gamma') {
      if (r.total === null || r.total < 0) continue;
      post = posterior('gamma', g, { y: r.total, e }, priors.level);
    } else {
      const v = variance.get(`${r.comp_season}|${r.player_id}|${r.metric_id}`);
      if (!v || r.total === null) continue;
      post = posterior('normal', g, { r: r.total / v.e, s2: v.s2, e: v.e }, priors.level);
    }
    const pool = pools.get(`${r.comp_season}|${r.position_group}|${r.metric_id}`);
    const pct = (x: number): number | null =>
      pool ? poolPercentile(pool, x, r.polarity, opts.minPoolSize) : null;
    // lower_better flips which end of the value interval is the low percentile.
    const a = pct(post.lo);
    const b = pct(post.hi);
    const [pctLo, pctHi] = r.polarity === 'lower_better' ? [b, a] : [a, b];
    out.push(
      `('${r.comp_season}', ${r.player_id}, '${r.metric_id}', ${num(r.minutes)}, ${num(post.mean)}, ${num(post.lo)}, ${num(post.hi)}, ${num(post.sd)}, ${num(post.unitVar)}, ${num(pct(post.mean))}, ${num(pctLo)}, ${num(pctHi)})`,
    );
  }
  for (let i = 0; i < out.length; i += CHUNK) {
    await conn.run(`INSERT INTO player_season_shrunk VALUES ${out.slice(i, i + CHUNK).join(', ')}`);
  }
  return out.length;
}
