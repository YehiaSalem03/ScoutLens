/**
 * The shortlist behind `rank_players`.
 *
 * Design position: players are ordered by their values, never by stored percentiles. A percentile
 * ranks a player inside one position, so sorting a mixed list by it puts a midfielder with few
 * goals above a striker with many. With several metrics each player's standing is worked out from
 * the values of the filtered players, and the weakest standing decides, so the top names are good
 * at all of them. Stored percentiles are still shown beside each figure.
 */
import {
  METRICS_CATALOG,
  TUNABLES,
  metricById,
  type MetricDef,
  type PositionGroupId,
  type RatingGroupId,
} from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { RATING_PLURALS } from '../../../players/rating-card';
import { similarQuerySchema } from '../../../similarity/similarity.schemas';
import type { SimilarityService } from '../../../similarity/similarity.service';
import { ToolInputError } from '../tools/types';
import {
  ageFigure,
  Entities,
  figure,
  inSentence,
  sampleNote,
  shownName,
  type DataOutcome,
} from './figures';
import { MIDFIELD_GROUPS, ratingFigure, ratingRank, seasonIsRated, type Midfield } from './ratings';
import { findPlayer, findTeam, readPlayers, resolveComp, type PlayerRow } from './resolve';

/** Season totals the catalog does not list: every goal, and finishing against xG. */
export const EXTRA_METRICS = ['goals', 'goals_minus_xg'] as const;
export const RANK_METRIC_IDS = [
  ...METRICS_CATALOG.map((m) => m.id),
  ...EXTRA_METRICS,
] as unknown as [string, ...string[]];
export const RANK_ORDERS = ['rate', 'season_total', 'minutes', 'position_rating'] as const;
export const RANK_DEFAULT_LIMIT = 5;
export const RANK_MAX_LIMIT = 8;

export interface RankPlayersArgs {
  metrics?: string[] | undefined;
  position?: PositionGroupId[] | undefined;
  age_min?: number | undefined;
  age_max?: number | undefined;
  min_minutes?: number | undefined;
  max_minutes?: number | undefined;
  team?: string | undefined;
  exclude_teams?: string[] | undefined;
  similar_to?: string | undefined;
  midfield?: Midfield | undefined;
  order_by?: (typeof RANK_ORDERS)[number] | undefined;
  limit?: number | undefined;
  comp?: string | undefined;
}

export type Similar = SimilarityService['similar'];

interface MetricRow {
  player_id: number;
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
}

/** A player's row in the one rating group a list is read in. */
interface GroupRating {
  player_id: number;
  is_primary: boolean;
  between_roles: boolean;
  score: number;
  rank: number;
  pool_size: number;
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

type Reader = ReturnType<typeof reader>;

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

export async function rankPlayers(
  db: Db,
  args: RankPlayersArgs,
  similar: Similar,
): Promise<DataOutcome> {
  const ids = [...new Set(args.metrics ?? [])].slice(0, 5);
  const unknown = ids.filter((id) => !RANK_METRIC_IDS.includes(id));
  if (unknown.length > 0) throw new ToolInputError(`Unknown metric: ${unknown.join(', ')}.`);
  const order = args.order_by ?? 'rate';
  const byRating = order === 'position_rating';
  if (ids.length === 0 && !args.similar_to && !byRating)
    throw new ToolInputError('Give metrics, similar_to or both.');
  if (args.midfield && args.position?.length && !args.position.includes('DM_CM'))
    throw new ToolInputError('midfield is for position DM_CM only.');
  if (byRating && !args.midfield && args.position?.join() !== 'CB')
    throw new ToolInputError(
      "Ratings rank one group at a time: give position ['CB'], or midfield six or eight.",
    );

  const entities = new Entities();
  const caveats: string[] = [];
  let comp: string;
  const similarity = new Map<number, number>();
  let target: PlayerRow | undefined;
  if (args.similar_to) {
    const found = await findPlayer(db, args.similar_to, args.comp);
    if ('ambiguous' in found) return found.ambiguous;
    target = found.player;
    comp = target.comp_season;
    const result = await similar(
      target.player_id,
      similarQuerySchema.parse({ comp, limit: TUNABLES.similarity.maxLimit.value }),
    );
    if (!result.available) throw new ToolInputError(result.reason ?? 'No similar players.');
    for (const r of result.results)
      if (r.comp_season === comp) similarity.set(r.player_id, r.score);
  } else {
    comp = await resolveComp(db, args.comp);
  }

  let team: number | undefined;
  if (args.team) {
    const found = await findTeam(db, args.team, comp);
    if ('ambiguous' in found) return found.ambiguous;
    team = found.team.team_id;
  }
  const excluded = new Set<number>();
  for (const name of args.exclude_teams ?? []) {
    const found = await findTeam(db, name, comp);
    if ('ambiguous' in found) return found.ambiguous;
    excluded.add(found.team.team_id);
  }

  const minMinutes = args.min_minutes ?? TUNABLES.metrics.minMinutesLeague.value;
  // Zero is best on a fewer-is-better metric, so players who never do the job would lead it.
  const restricted = ids
    .map((id) => metricById(id))
    .filter((d) => d && (d.polarity === 'lower_better' || d.groups.join() === 'GK'));
  const positions: PositionGroupId[] | undefined = args.midfield
    ? ['DM_CM']
    : args.position?.length
      ? args.position
      : restricted.length > 0
        ? [...new Set(restricted.flatMap((d) => d!.groups))]
        : undefined;

  const ratingGroup: RatingGroupId | undefined = args.midfield
    ? MIDFIELD_GROUPS[args.midfield]
    : byRating
      ? 'CB'
      : undefined;
  if (ratingGroup && !(await seasonIsRated(db, comp)))
    throw new ToolInputError('This data has no position ratings.');
  const ratings = ratingGroup
    ? await readGroup(db, comp, ratingGroup)
    : new Map<number, GroupRating>();
  // A midfield pool is narrower than the stored percentiles' pool, so it is read and named.
  const inPool = args.midfield
    ? await readPoolPercentiles(db, comp, ratingGroup!)
    : new Map<string, number | null>();

  const filtered = (await readPlayers(db, comp)).filter(
    (p) =>
      p.minutes >= minMinutes &&
      (args.max_minutes === undefined || p.minutes <= args.max_minutes) &&
      (!positions || (p.position_group !== null && positions.includes(p.position_group))) &&
      (team === undefined || p.team_id === team) &&
      (p.team_id === null || !excluded.has(p.team_id)) &&
      // A player between roles has a row in both midfield groups, so is on both lists.
      (!ratingGroup || ratings.has(p.player_id)) &&
      (!target || similarity.has(p.player_id)),
  );
  const ageLimited = args.age_min !== undefined || args.age_max !== undefined;
  const aged = filtered.filter(
    (p) =>
      !ageLimited ||
      (p.age !== null &&
        (args.age_min === undefined || p.age >= args.age_min) &&
        (args.age_max === undefined || p.age <= args.age_max)),
  );
  const noAge = ageLimited ? filtered.filter((p) => p.age === null).length : 0;
  if (noAge > 0)
    caveats.push(`${noAge} ${noAge === 1 ? 'player' : 'players'} of unknown age left out.`);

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
  const pool = aged.filter((p) => readers.every((r) => r.value(p.player_id) !== null));
  const unranked = aged.length - pool.length;
  if (unranked > 0)
    caveats.push(
      `${unranked} players were left out because the data has no ranked value for them on every metric.`,
    );
  if (minMinutes < TUNABLES.metrics.minMinutesLeague.value)
    caveats.push('Players with few minutes have no per 90 figures, so most cannot be ranked.');

  const sorted = byRating
    ? sortByRating(pool, ratings)
    : sortPool(pool, readers, order, similarity);
  const limit = Math.min(args.limit ?? RANK_DEFAULT_LIMIT, RANK_MAX_LIMIT);
  if (target) entities.player(target.player_id, shownName(target));

  const names = readers.map((r) => r.label).join(', ');
  // First in a narrowed list is not first in the league, so it is not called a rank.
  // The usual minutes, and a position no other could be measured in (goals prevented), do not.
  const everyone = new Set(['metrics', 'order_by', 'limit', 'comp']);
  if (minMinutes === TUNABLES.metrics.minMinutesLeague.value) everyone.add('min_minutes');
  if (positions && readers.every((r) => r.def?.groups.every((g) => positions.includes(g))))
    everyone.add('position');
  const narrowed = Object.entries(args).some(([key, v]) => v !== undefined && !everyone.has(key));
  const rows = sorted.slice(0, limit).map((p, i) => {
    const name = entities.player(p.player_id, shownName(p));
    const sample = sampleNote(p.minutes);
    const figures: Record<string, unknown> = {};
    const totals: Record<string, unknown> = {};
    for (const r of readers) {
      const m = metrics(p.player_id, r.id);
      if (!r.def) {
        const unit = r.id === 'goals' ? 'goals' : 'goals against xG';
        totals[r.id] = figure(r.value(p.player_id), `${name} ${r.label}`, unit, { sample });
        continue;
      }
      const key = `${p.player_id}|${r.id}`;
      const narrow = inPool.has(key);
      figures[r.id] = figure(
        r.rate ? r.value(p.player_id) : m?.per90,
        `${name} ${r.label}${r.rate ? '' : ' per 90'}`,
        r.def.unit,
        {
          percentile: narrow ? inPool.get(key) : m?.percentile,
          pool: narrow ? RATING_PLURALS[ratingGroup!] : undefined,
          sample,
          lower: r.def.polarity === 'lower_better',
        },
      );
      if (order === 'season_total' && !r.rate)
        totals[r.id] = figure(m?.total, `${name} ${r.label} in the season`, 'season total');
    }
    const rating = ratings.get(p.player_id);
    const ranked = rating && { ...rating, rating_group: ratingGroup! };
    const rated = byRating &&
      ranked && {
        rating: ratingFigure(name, ratingGroup!, ranked.score),
        ...(ranked.is_primary
          ? { rank: ratingRank(name, ranked, true) }
          : { would_rank: ratingRank(name, ranked, false) }),
      };
    // In rating order the only rank is the rating's own, and a player of the other group has none.
    const place = byRating
      ? ranked?.is_primary
        ? ratingRank(name, ranked, true)
        : null
      : figure(
          i + 1,
          `${name} place on ${names}, ${narrowed ? 'place' : 'rank'} of ${sorted.length}`,
          narrowed ? 'place' : 'rank',
        );
    return {
      ...(place ? { rank: place } : {}),
      name,
      team: entities.team(p.team_id, p.team),
      position: p.position_group,
      role: p.role,
      age: ageFigure(p.age, name),
      minutes: figure(p.minutes, `${name} minutes`, 'minutes'),
      ...(sample ? { sample } : {}),
      ...(rating?.between_roles ? { between_roles: true } : {}),
      ...(rated ? { position_rating: rated } : {}),
      ...(target
        ? {
            similarity: figure(
              similarity.get(p.player_id),
              `${name} similarity to ${shownName(target)}`,
            ),
          }
        : {}),
      ...(Object.keys(figures).length > 0 ? { metrics: figures } : {}),
      ...(Object.keys(totals).length > 0 ? { season_totals: totals } : {}),
    };
  });

  const rankedOn = byRating ? 'position rating' : names;
  return {
    title: target
      ? `Players like ${shownName(target)}${rankedOn ? ` ranked on ${rankedOn}` : ''}`
      : byRating
        ? `Best rated ${RATING_PLURALS[ratingGroup!]}`
        : `Ranked players on ${names}`,
    data: {
      matched: figure(pool.length, 'players matching the filters', 'players'),
      ordering: describeOrder(readers, order),
      minimum_minutes: figure(minMinutes, 'minimum minutes', 'minutes'),
      players: rows,
    },
    entities: entities.all(),
    caveats,
  };
}

async function readGroup(
  db: Db,
  comp: string,
  group: RatingGroupId,
): Promise<Map<number, GroupRating>> {
  const rows = await db.all<GroupRating>(
    `SELECT player_id::INTEGER AS player_id, is_primary, between_roles, score,
            rank::INTEGER AS rank, pool_size::INTEGER AS pool_size
     FROM player_rating WHERE comp_season = ? AND rating_group = ?`,
    [comp, group],
  );
  return new Map(rows.map((r) => [r.player_id, r]));
}

/** The pool percentile of every stat of the group's rating, keyed by player and metric. */
async function readPoolPercentiles(
  db: Db,
  comp: string,
  group: RatingGroupId,
): Promise<Map<string, number | null>> {
  const rows = await db.all<{ player_id: number; metric_id: string; percentile: number | null }>(
    `SELECT player_id::INTEGER AS player_id, metric_id, percentile
     FROM player_rating_metric WHERE comp_season = ? AND rating_group = ?`,
    [comp, group],
  );
  return new Map(rows.map((r) => [`${r.player_id}|${r.metric_id}`, r.percentile]));
}

function sortByRating(pool: PlayerRow[], ratings: Map<number, GroupRating>): PlayerRow[] {
  const score = (p: PlayerRow) => ratings.get(p.player_id)!.score;
  return [...pool].sort(
    (a, b) => score(b) - score(a) || b.minutes - a.minutes || a.player_id - b.player_id,
  );
}

function sortPool(
  pool: PlayerRow[],
  readers: Reader[],
  order: (typeof RANK_ORDERS)[number],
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

function describeOrder(readers: Reader[], order: (typeof RANK_ORDERS)[number]): string {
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
