/**
 * Set pieces: which restart each shot came from, and each team's totals for and against.
 *
 * Design position: StatsBomb's play_pattern labels a whole possession, so a shot long after a
 * corner still reads "From Corner". A shot here belongs to a set piece only if it follows the
 * team's own restart within `windowSeconds` in the same possession. shot_origin is the single
 * definition; the rules and the evidence for them are in docs/METRICS.md. Runs inside
 * applyTeamMetrics after team_match, which fixes the matches that count (scored ones).
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { rows } from '../../build/duck.ts';
import type { SetPieceConfig } from './config.ts';
import { poissonBinomial } from './probability.ts';

/** The types that are set pieces; their sum is the `set_pieces` subtotal. */
const SET_PIECE_TYPES = ['corner', 'free_kick', 'direct_free_kick', 'long_throw'] as const;
/** Every type a shot can have, so that together they close on a team's totals. */
const ORIGINS = [...SET_PIECE_TYPES, 'penalty', 'open_play'] as const;
type Origin = (typeof ORIGINS)[number];
const SIDES = ['for', 'against'] as const;
/** Only these are ranked: the other types are too rare over a season for a rank to mean much. */
const RANKED_ORIGINS = ['set_pieces', 'corner'] as const;
const RANKED_STATS = ['shots', 'xg'] as const;
/** One ranked figure per side, origin and stat, in this order. */
const RANKED = SIDES.flatMap((side) =>
  RANKED_ORIGINS.flatMap((origin) => RANKED_STATS.map((stat) => ({ side, origin, stat }))),
);
const INSERT_BATCH = 500;
/** Float noise allowed when a cumulative probability is compared with its target. */
const EPSILON = 1e-9;

/**
 * The restarts a shot can follow. `kind` is what a later shot becomes; NULL (a free kick from the
 * team's own half, a throw that is not long, a penalty) means open play, and still replaces any
 * earlier restart of the possession. A direct free kick is followed by free-kick rebounds.
 * `counted` is the type the restart is counted under.
 */
function createRestartSql(cfg: SetPieceConfig): string {
  return `CREATE TEMP TABLE _t_sp_restart AS
WITH pass AS (
  SELECT match_id, possession, team_id, idx, t_ms, player_id,
    CASE
      WHEN pass_type = 'Corner' THEN 'corner'
      WHEN pass_type = 'Free Kick' AND x >= ${cfg.freeKickMinX} THEN 'free_kick'
      WHEN pass_type = 'Throw-in' AND x >= ${cfg.longThrowMinX} AND end_x >= ${cfg.boxMinX}
        AND end_y BETWEEN ${cfg.boxMinY} AND ${cfg.boxMaxY} THEN 'long_throw'
    END AS kind
  FROM events
  WHERE period <= 4 AND type = 'Pass' AND pass_type IN ('Corner', 'Free Kick', 'Throw-in')
), shot AS (
  SELECT e.match_id, e.possession, e.team_id, e.idx, e.t_ms, s.player_id, s.is_penalty, s.shot_type
  FROM shots s JOIN events e ON e.event_id = s.event_id
  WHERE e.period <= 4 AND (s.is_penalty OR s.shot_type IN ('Free Kick', 'Corner'))
)
SELECT match_id, possession, team_id, idx, t_ms, player_id, kind, kind AS counted FROM pass
UNION ALL
SELECT match_id, possession, team_id, idx, t_ms, player_id,
  CASE WHEN is_penalty THEN NULL WHEN shot_type = 'Corner' THEN 'corner' ELSE 'free_kick' END,
  CASE WHEN is_penalty THEN NULL WHEN shot_type = 'Corner' THEN 'corner' ELSE 'direct_free_kick' END
FROM shot`;
}

/** One row per shot: penalty, then the direct attempts, then the latest restart within the window. */
function insertShotOriginSql(cfg: SetPieceConfig): string {
  return `INSERT INTO shot_origin
WITH shot AS (
  SELECT s.event_id, s.match_id, s.team_id, s.player_id, s.is_penalty, s.shot_type,
    e.possession, e.idx, e.t_ms
  FROM shots s
  JOIN events e ON e.event_id = s.event_id
  JOIN team_match t ON t.match_id = s.match_id AND t.team_id = s.team_id
  WHERE e.period <= 4
), typed AS (
  SELECT s.event_id, s.match_id, s.team_id, s.player_id, r.player_id AS restart_taker,
    (s.t_ms - r.t_ms) / 1000.0 AS seconds,
    CASE
      WHEN s.is_penalty THEN 'penalty'
      WHEN s.shot_type = 'Free Kick' THEN 'direct_free_kick'
      WHEN s.shot_type = 'Corner' THEN 'corner'
      WHEN s.t_ms - r.t_ms <= ${cfg.windowSeconds * 1000} THEN COALESCE(r.kind, 'open_play')
      ELSE 'open_play'
    END AS origin,
    COALESCE(s.shot_type IN ('Free Kick', 'Corner'), FALSE) AS direct
  FROM shot s
  ASOF LEFT JOIN _t_sp_restart r
    ON s.match_id = r.match_id AND s.possession = r.possession AND s.team_id = r.team_id
    AND s.idx > r.idx
)
SELECT event_id, match_id, team_id, origin,
  CASE WHEN origin IN ('penalty', 'open_play') THEN NULL WHEN direct THEN player_id ELSE restart_taker END,
  CASE WHEN origin IN ('penalty', 'open_play') THEN NULL WHEN direct THEN 0 ELSE seconds END
FROM typed`;
}

interface Tally {
  restarts: number;
  shots: number;
  goals: number;
  xgs: number[];
}
/** One team in one match: a tally for each origin. */
type MatchTally = Record<Origin, Tally>;

const emptyMatch = (): MatchTally =>
  Object.fromEntries(
    ORIGINS.map((o) => [o, { restarts: 0, shots: 0, goals: 0, xgs: [] as number[] }]),
  ) as unknown as MatchTally;

const sumTallies = (tallies: readonly Tally[]): Tally => ({
  restarts: tallies.reduce((a, t) => a + t.restarts, 0),
  shots: tallies.reduce((a, t) => a + t.shots, 0),
  goals: tallies.reduce((a, t) => a + t.goals, 0),
  xgs: tallies.flatMap((t) => t.xgs),
});

interface TeamMatches {
  compSeason: string;
  teamId: number;
  /** In match id order. */
  matches: { own: MatchTally; opp: MatchTally }[];
}

/** Every team of every comp-season with its matches, each as its own tally and its opponent's. */
async function teamMatches(conn: DuckDBConnection): Promise<TeamMatches[]> {
  const tallies = new Map<string, MatchTally>();
  const tally = (match: number, team: number): MatchTally => {
    const key = `${match}:${team}`;
    let t = tallies.get(key);
    if (!t) tallies.set(key, (t = emptyMatch()));
    return t;
  };

  const shots = await rows<{
    match_id: number;
    team_id: number;
    origin: Origin;
    is_goal: boolean;
    xg: number | null;
  }>(
    conn,
    `SELECT o.match_id, o.team_id, o.origin, s.is_goal, s.xg
     FROM shot_origin o JOIN shots s USING (event_id) ORDER BY o.match_id, o.team_id, o.event_id`,
  );
  for (const s of shots) {
    const t = tally(s.match_id, s.team_id)[s.origin];
    t.shots += 1;
    if (s.is_goal) t.goals += 1;
    if (s.xg !== null) t.xgs.push(s.xg);
  }

  const restarts = await rows<{ match_id: number; team_id: number; origin: Origin; n: number }>(
    conn,
    `SELECT r.match_id, r.team_id, r.counted AS origin, count(*)::INTEGER AS n
     FROM _t_sp_restart r
     JOIN team_match t ON t.match_id = r.match_id AND t.team_id = r.team_id
     WHERE r.counted IS NOT NULL GROUP BY 1, 2, 3`,
  );
  for (const r of restarts) tally(r.match_id, r.team_id)[r.origin].restarts = r.n;

  const sides = await rows<{
    comp_season: string;
    match_id: number;
    team_id: number;
    opp_id: number;
  }>(
    conn,
    `SELECT m.comp_season, t.match_id, t.team_id, t.opp_id
     FROM team_match t JOIN matches m ON m.match_id = t.match_id
     ORDER BY m.comp_season, t.team_id, t.match_id`,
  );
  const teams = new Map<string, TeamMatches>();
  for (const s of sides) {
    const key = `${s.comp_season}:${s.team_id}`;
    let team = teams.get(key);
    if (!team)
      teams.set(key, (team = { compSeason: s.comp_season, teamId: s.team_id, matches: [] }));
    team.matches.push({ own: tally(s.match_id, s.team_id), opp: tally(s.match_id, s.opp_id) });
  }
  return [...teams.values()];
}

/**
 * The goals these chances give in the central `range` of cases: the smallest counts whose
 * cumulative Poisson-binomial probability reaches each tail.
 */
export function goalRange(xgs: readonly number[], range: number): [number, number] {
  const dist = poissonBinomial(xgs);
  const quantile = (q: number): number => {
    let cumulative = 0;
    for (const [goals, p] of dist.entries()) {
      cumulative += p;
      if (cumulative >= q - EPSILON) return goals;
    }
    return dist.length - 1;
  };
  const tail = (1 - range) / 2;
  return [quantile(tail), quantile(1 - tail)];
}

export interface RankRange {
  rank: number;
  lo: number;
  hi: number;
}

/** A small seeded generator (mulberry32) on [0, 1), so two builds resample the same matches. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Per-match rate, rounded so float noise in an xG sum cannot break a tie. */
const perMatch = (total: number, matches: number): number =>
  Math.round((total / matches) * 1e9) / 1e9;

/** 1 + how many values are strictly better, so ties share a rank. */
const rankOf = (value: number, all: readonly number[], fewestFirst: boolean): number =>
  1 + all.filter((other) => (fewestFirst ? other < value : other > value)).length;

/** The smallest rank that at least `q` of the rounds reach, from a count of rounds per rank. */
function quantileRank(rounds: Int32Array, q: number, total: number): number {
  let cumulative = 0;
  for (const [rank, n] of rounds.entries()) {
    cumulative += n;
    if (cumulative >= q * total - EPSILON) return rank;
  }
  return rounds.length - 1;
}

/**
 * League ranks per match played and their likely ranges, for the teams of one comp-season in id
 * order. Each round redraws every team's own matches with replacement and ranks all the teams
 * again; the range is the central `cfg.range` of those ranks, widened to hold the observed one.
 * The result is indexed [team][RANKED].
 */
function rankRanges(teams: readonly TeamMatches[], cfg: SetPieceConfig): RankRange[][] {
  const values = teams.map((team) =>
    team.matches.map((m) =>
      RANKED.map(({ side, origin, stat }) => {
        const match = side === 'for' ? m.own : m.opp;
        const types = origin === 'set_pieces' ? SET_PIECE_TYPES : [origin];
        const t = sumTallies(types.map((type) => match[type]));
        return stat === 'shots' ? t.shots : t.xgs.reduce((a, b) => a + b, 0);
      }),
    ),
  );
  /** Each team's rates over as many matches as it played, `pick` choosing the i-th one. */
  const rates = (pick: (i: number, matches: number) => number): number[][] =>
    values.map((matches) => {
      const sums = new Array<number>(RANKED.length).fill(0);
      for (let i = 0; i < matches.length; i++)
        matches[pick(i, matches.length)]?.forEach((v, k) => (sums[k] = (sums[k] ?? 0) + v));
      return sums.map((s) => perMatch(s, matches.length));
    });
  const ranksOf = (table: number[][]): number[][] => {
    const columns = RANKED.map(({ side }, k) => {
      const column = table.map((r) => r[k] ?? 0);
      return column.map((v) => rankOf(v, column, side === 'against'));
    });
    return table.map((_, team) => columns.map((c) => c[team] ?? 1));
  };

  const observed = ranksOf(rates((i) => i));
  const rounds = teams.map(() => RANKED.map(() => new Int32Array(teams.length + 1)));
  const random = seededRandom(cfg.seed);
  for (let round = 0; round < cfg.resamples; round++) {
    ranksOf(rates((_, n) => Math.floor(random() * n))).forEach((ranks, team) =>
      ranks.forEach((rank, k) => {
        const counts = rounds[team]?.[k];
        if (counts) counts[rank] = (counts[rank] ?? 0) + 1;
      }),
    );
  }

  const tail = (1 - cfg.range) / 2;
  return observed.map((ranks, team) =>
    ranks.map((rank, k) => {
      const counts = rounds[team]?.[k] ?? new Int32Array(1);
      return {
        rank,
        lo: Math.min(rank, quantileRank(counts, tail, cfg.resamples)),
        hi: Math.max(rank, quantileRank(counts, 1 - tail, cfg.resamples)),
      };
    }),
  );
}

const sqlValue = (v: string | number | null): string =>
  v === null ? 'NULL' : typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : String(v);

async function insert(
  conn: DuckDBConnection,
  table: string,
  values: readonly (readonly (string | number | null)[])[],
): Promise<void> {
  for (let i = 0; i < values.length; i += INSERT_BATCH) {
    const batch = values.slice(i, i + INSERT_BATCH).map((r) => `(${r.map(sqlValue).join(', ')})`);
    await conn.run(`INSERT INTO ${table} VALUES ${batch.join(',\n')}`);
  }
}

async function insertTeamSetPieces(
  conn: DuckDBConnection,
  cfg: SetPieceConfig,
  teams: readonly TeamMatches[],
  hasXg: boolean,
): Promise<void> {
  const ranks = new Map<TeamMatches, RankRange[]>();
  for (const compSeason of new Set(teams.map((t) => t.compSeason))) {
    const league = teams.filter((t) => t.compSeason === compSeason);
    if (league.length < 2) continue;
    rankRanges(league, cfg).forEach((r, i) => {
      const team = league[i];
      if (team) ranks.set(team, r);
    });
  }
  const out: (string | number | null)[][] = [];
  for (const team of teams) {
    for (const side of SIDES) {
      const matches = team.matches.map((m) => (side === 'for' ? m.own : m.opp));
      for (const origin of [...ORIGINS, 'set_pieces'] as const) {
        const types = origin === 'set_pieces' ? SET_PIECE_TYPES : [origin];
        const total = sumTallies(matches.flatMap((m) => types.map((t) => m[t])));
        const [lo, hi] = hasXg ? goalRange(total.xgs, cfg.range) : [null, null];
        const countsRestarts = origin !== 'penalty' && origin !== 'open_play';
        const ranked = (stat: (typeof RANKED_STATS)[number]): (number | null)[] => {
          const k = RANKED.findIndex(
            (r) => r.side === side && r.origin === origin && r.stat === stat,
          );
          const found = k < 0 || (stat === 'xg' && !hasXg) ? undefined : ranks.get(team)?.[k];
          return found ? [found.rank, found.lo, found.hi] : [null, null, null];
        };
        out.push([
          team.compSeason,
          team.teamId,
          side,
          origin,
          countsRestarts ? total.restarts : null,
          total.shots,
          total.goals,
          hasXg ? total.xgs.reduce((a, b) => a + b, 0) : null,
          lo,
          hi,
          ...ranked('shots'),
          ...ranked('xg'),
        ]);
      }
    }
  }
  await insert(conn, 'team_set_piece', out);
}

/**
 * One row per team and player who took a restart. Restarts are counted from the restart list; what
 * followed them comes from shot_origin, so it uses the same rules as the team totals.
 */
function insertTakerSql(hasXg: boolean): string {
  return `INSERT INTO team_set_piece_taker
WITH taken AS (
  SELECT m.comp_season, r.team_id, r.player_id,
    count(*) FILTER (WHERE r.counted = 'corner') AS corners,
    count(*) FILTER (WHERE r.counted = 'free_kick') AS free_kicks,
    count(*) FILTER (WHERE r.counted = 'long_throw') AS long_throws,
    count(*) FILTER (WHERE r.counted = 'direct_free_kick') AS direct_free_kicks
  FROM _t_sp_restart r
  JOIN team_match t ON t.match_id = r.match_id AND t.team_id = r.team_id
  JOIN matches m ON m.match_id = r.match_id
  WHERE r.counted IS NOT NULL AND r.player_id IS NOT NULL
  GROUP BY 1, 2, 3
), after AS (
  SELECT m.comp_season, o.team_id, o.taker_id AS player_id,
    count(*) FILTER (WHERE o.origin = 'direct_free_kick' AND s.is_goal) AS direct_goals,
    count(*) FILTER (WHERE o.origin <> 'direct_free_kick') AS shots,
    count(*) FILTER (WHERE o.origin <> 'direct_free_kick' AND s.is_goal) AS goals,
    COALESCE(sum(s.xg) FILTER (WHERE o.origin <> 'direct_free_kick'), 0) AS xg
  FROM shot_origin o
  JOIN shots s ON s.event_id = o.event_id
  JOIN matches m ON m.match_id = o.match_id
  WHERE o.taker_id IS NOT NULL
  GROUP BY 1, 2, 3
)
SELECT t.comp_season, t.team_id, t.player_id, t.corners, t.free_kicks, t.long_throws,
  t.direct_free_kicks, COALESCE(a.direct_goals, 0), COALESCE(a.shots, 0), COALESCE(a.goals, 0),
  ${hasXg ? 'COALESCE(a.xg, 0)' : 'NULL'}
FROM taken t
LEFT JOIN after a
  ON a.comp_season = t.comp_season AND a.team_id = t.team_id AND a.player_id = t.player_id`;
}

export async function applySetPieces(
  conn: DuckDBConnection,
  cfg: SetPieceConfig,
  hasXg: boolean,
): Promise<void> {
  for (const t of ['team_set_piece_taker', 'team_set_piece', 'shot_origin'])
    await conn.run(`DELETE FROM ${t}`);
  await conn.run('DROP TABLE IF EXISTS _t_sp_restart');
  try {
    await conn.run(createRestartSql(cfg));
    await conn.run(insertShotOriginSql(cfg));
    await insertTeamSetPieces(conn, cfg, await teamMatches(conn), hasXg);
    await conn.run(insertTakerSql(hasXg));
  } finally {
    await conn.run('DROP TABLE IF EXISTS _t_sp_restart');
  }
}
