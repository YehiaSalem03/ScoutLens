/**
 * The position rating of a centre-back or a midfielder: the card, the pool words and the reads the
 * other cards share.
 *
 * The scores are the pipeline's (player_rating), never worked out here. A midfield
 * rating compares a player with the 6s or the 8s only, so every percentile taken from one carries
 * that pool's name and size, and cannot be read as a percentile among all midfielders. A database
 * with no rating rows gives no rating and leaves every other card as it was.
 */
import {
  metricById,
  ordinal,
  RATING_GROUPS,
  ratingMetricIds,
  RATINGS,
  TUNABLES,
  type PositionGroupId,
  type RatingGroupId,
  type RatingWeight,
} from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { Db } from '../data/duckdb.service';
import type { PlayerCtx, PlayerMetricRow } from './context';

export const RATING_PLURALS: Readonly<Record<RatingGroupId, string>> = {
  CB: 'centre-backs',
  MID6: 'holding midfielders',
  MID8: 'box-to-box or playmaker midfielders',
};

/** "36 holding midfielders": who a rating's percentiles and ranks are read against. */
export const poolLabel = (group: RatingGroupId, size: number): string =>
  `${size} ${RATING_PLURALS[group]}`;

/** Each position group as the plural a sentence uses. */
export const GROUP_PLURALS: Readonly<Record<PositionGroupId, string>> = {
  GK: 'goalkeepers',
  CB: 'centre-backs',
  FB: 'full-backs',
  DM_CM: 'midfielders',
  AM_W: 'attacking midfielders and wingers',
  ST: 'strikers',
};

/** "67 midfielders": who a percentile within the position group is read against. */
export const groupPoolLabel = (group: PositionGroupId, size: number): string =>
  `${size} ${GROUP_PLURALS[group]}`;

/** The rating groups of a position: one for centre-backs, two for midfielders, none elsewhere. */
export const ratingGroupsOf = (position: PositionGroupId | null): RatingGroupId[] =>
  RATING_GROUPS.filter((g) => RATINGS[g].positionGroup === position);

export const RATING_LIMITS =
  'The weights are football judgement, not fitted to results, and positioning cannot be seen in this data.';

export const WIDER_POOL_NOTE =
  'Percentiles here are against all midfielders, not only the group the rating compares with.';

export interface RatingStat {
  weight: number;
  percentile: number | null;
}

/** One `player_rating` row with its stats. */
export interface PlayerRating {
  rating_group: RatingGroupId;
  is_primary: boolean;
  between_roles: boolean;
  score: number;
  defending: number | null;
  on_ball: number | null;
  rank: number;
  pool_size: number;
  metrics: ReadonlyMap<string, RatingStat>;
}

/** The player's ratings in one competition-season, the player's own group first. */
export async function readRatings(
  db: Db,
  playerId: number,
  compSeason: string,
): Promise<PlayerRating[]> {
  const ratings = await db.all<Omit<PlayerRating, 'metrics'>>(
    `SELECT rating_group, is_primary, between_roles, score, defending, on_ball,
            rank::INTEGER AS rank, pool_size::INTEGER AS pool_size
     FROM player_rating WHERE player_id = ? AND comp_season = ?
     ORDER BY is_primary DESC, rating_group`,
    [playerId, compSeason],
  );
  if (ratings.length === 0) return [];
  const stats = await db.all<RatingStat & { rating_group: RatingGroupId; metric_id: string }>(
    `SELECT rating_group, metric_id, weight, percentile
     FROM player_rating_metric WHERE player_id = ? AND comp_season = ?`,
    [playerId, compSeason],
  );
  return ratings.map((r) => ({
    ...r,
    metrics: new Map(
      stats.filter((s) => s.rating_group === r.rating_group).map((s) => [s.metric_id, s]),
    ),
  }));
}

/** The rating of the player's own group, the one the radar and key stats are drawn from. */
export async function primaryRating(ctx: PlayerCtx): Promise<PlayerRating | undefined> {
  if (ratingGroupsOf(ctx.positionGroup).length === 0) return undefined;
  return (await ctx.ratings()).find((r) => r.is_primary);
}

/** The note of a card that still ranks a rated midfielder against all midfielders; null otherwise. */
export async function widerPoolNote(ctx: PlayerCtx): Promise<string | null> {
  const rating = await primaryRating(ctx);
  return rating && rating.rating_group !== 'CB' ? WIDER_POOL_NOTE : null;
}

export const ratingWeights = (group: RatingGroupId): RatingWeight[] =>
  RATINGS[group].parts.flatMap((part) => [...part.weights]);

/** The minutes a season needs before a rating, which depends on the kind of competition. */
export async function ratingBar(db: Db, compSeason: string): Promise<number> {
  const [comp] = await db.all<{ kind: string | null }>(
    'SELECT kind FROM competitions WHERE comp_season = ?',
    [compSeason],
  );
  const { minMinutesTournament, minMinutesLeague } = TUNABLES.metrics;
  return (comp?.kind === 'tournament' ? minMinutesTournament : minMinutesLeague).value;
}

/** Why a player has no rating, in words. */
export async function unratedReason(
  ctx: Pick<PlayerCtx, 'db' | 'compSeason' | 'positionGroup' | 'minutes'>,
): Promise<string> {
  const groups = ratingGroupsOf(ctx.positionGroup);
  if (groups.length === 0) return 'Ratings cover centre-backs and midfielders only.';
  const bar = await ratingBar(ctx.db, ctx.compSeason);
  if (ctx.minutes < bar) {
    return `A rating needs ${bar} minutes in the season; this player has ${Math.round(ctx.minutes)}.`;
  }
  const [rated] = await ctx.db.all<{ n: number }>(
    `SELECT count(*)::INTEGER AS n FROM player_rating
     WHERE comp_season = ? AND rating_group IN (${groups.map(() => '?').join(', ')})`,
    [ctx.compSeason, ...groups],
  );
  if (!rated?.n) {
    const who = ctx.positionGroup === 'CB' ? 'centre-backs' : 'midfielders';
    return `No ${who} are rated in this data: it was built without these ratings, or too few players reach the minutes bar.`;
  }
  return 'This player has no rating: the data lacks figures the rating needs.';
}

/** A centre-back's two parts; a midfield rating is one part, so it lists none. */
function partScores(r: PlayerRating) {
  const { parts } = RATINGS[r.rating_group];
  if (parts.length < 2) return [];
  return parts.map((p) => ({
    id: p.id,
    label: p.label,
    share: p.share,
    score: p.id === 'on_ball' ? r.on_ball : r.defending,
  }));
}

function statRows(r: PlayerRating, season: ReadonlyMap<string, PlayerMetricRow>) {
  const weights = new Map(ratingWeights(r.rating_group).map((w) => [w.metric_id, w]));
  return ratingMetricIds(r.rating_group).map((id) => {
    const def = metricById(id)!;
    const weight = weights.get(id)!;
    return {
      rating_group: r.rating_group,
      part_id: RATINGS[r.rating_group].parts.find((p) => p.weights.includes(weight))!.id,
      metric_id: id,
      label: def.label,
      unit: def.unit,
      kind: def.kind,
      polarity: weight.direction,
      weight: weight.weight,
      reason: weight.reason,
      percentile: r.metrics.get(id)?.percentile ?? null,
      per90: season.get(id)?.per90 ?? null,
      total: season.get(id)?.total ?? null,
      pool_size: r.pool_size,
      pool_label: poolLabel(r.rating_group, r.pool_size),
    };
  });
}

export async function buildRatingCard(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'rating',
    title: 'Rating',
    type: 'table' as const,
    subtitle: 'Position rating from the whole competition-season',
  };
  const meta = { position_group: ctx.positionGroup, comp_season: ctx.compSeason };
  const primary = await primaryRating(ctx);
  if (!primary) {
    return new CardBuilder({ ...base, meta, emptyReason: await unratedReason(ctx) });
  }
  const ratings = await ctx.ratings();
  const season = new Map((await ctx.metrics()).map((m) => [m.metric_id, m]));
  const ranks = ratings.map(
    (r) => `${ordinal(r.rank)} of ${poolLabel(r.rating_group, r.pool_size)}`,
  );
  const card = new CardBuilder({
    ...base,
    kpis: ratings.map((r) => ({
      rating_group: r.rating_group,
      label: RATINGS[r.rating_group].label,
      is_primary: r.is_primary,
      score: r.score,
      rank: r.rank,
      pool_size: r.pool_size,
      pool_label: poolLabel(r.rating_group, r.pool_size),
      parts: partScores(r),
    })),
    rows: ratings.flatMap((r) => statRows(r, season)),
    insight: `Rated ${ranks.join(', and ')}.`,
    meta: {
      ...meta,
      minutes: Math.round(ctx.minutes),
      rating_group: primary.rating_group,
      between_roles: primary.between_roles,
      pool_size: primary.pool_size,
      pool_label: poolLabel(primary.rating_group, primary.pool_size),
    },
  });
  if (primary.between_roles) {
    card.note(
      'Between roles: this way of playing is close to both midfield groups, so both ranks are shown.',
    );
  }
  return card.note(RATING_LIMITS);
}
