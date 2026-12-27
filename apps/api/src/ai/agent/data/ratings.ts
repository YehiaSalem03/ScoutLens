/**
 * The position ratings as the chat's data tools show them.
 *
 * Design position: the scores and ranks are the stored rows the player page's Rating card reads, so
 * the two cannot disagree. A midfield rating is ranked among the 6s or the 8s only, so every figure
 * names its pool. A rank in the group that is not the player's own has its own unit: it never
 * proves that the player is first at anything.
 */
import { RATINGS, type PositionGroupId, type RatingGroupId } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import {
  poolLabel,
  RATING_PLURALS,
  ratingBar,
  ratingGroupsOf,
  readRatings,
  unratedReason,
  type PlayerRating,
} from '../../../players/rating-card';
import { figure, inSentence, RATING_UNIT, rankBand, type Figure } from './figures';

export const MIDFIELD_GROUPS = { six: 'MID6', eight: 'MID8' } as const;
export type Midfield = keyof typeof MIDFIELD_GROUPS;

export async function seasonIsRated(db: Db, compSeason: string): Promise<boolean> {
  const [row] = await db.all<{ n: number }>(
    'SELECT count(*)::INTEGER AS n FROM player_rating WHERE comp_season = ?',
    [compSeason],
  );
  return Boolean(row?.n);
}

export function ratingFigure(name: string, group: RatingGroupId, score: number): Figure | null {
  return figure(score, `${name} rating among ${RATING_PLURALS[group]}`, RATING_UNIT);
}

type Ranked = Pick<PlayerRating, 'rating_group' | 'rank' | 'pool_size'>;

/** The word for a rank comes from its place in the pool, as for a team's league rank. */
export function ratingRank(name: string, r: Ranked, own: boolean): Figure | null {
  const pool = poolLabel(r.rating_group, r.pool_size);
  return figure(
    r.rank,
    `${name} rating, ${own ? '' : 'would rank, '}rank of ${pool}`,
    own ? 'rank' : 'would rank',
    {
      band: rankBand(r.rank, r.pool_size),
      pool: RATING_PLURALS[r.rating_group],
      of: r.pool_size,
    },
  );
}

export type RatingRow = Ranked &
  Pick<PlayerRating, 'is_primary' | 'score' | 'defending' | 'on_ball'>;

/** One group's rating: score, rank and, for a centre-back, the two parts. */
export function ratingEntry(name: string, r: RatingRow) {
  const group = r.rating_group;
  const part = (score: number | null, words: string) =>
    figure(score, `${name} ${words} rating among ${RATING_PLURALS[group]}`, RATING_UNIT);
  return {
    group: inSentence(RATINGS[group].label),
    rating: ratingFigure(name, group, r.score),
    rank: ratingRank(name, r, r.is_primary),
    ...(RATINGS[group].parts.length > 1
      ? {
          defending: part(r.defending, 'defending'),
          on_the_ball: part(r.on_ball, 'on the ball'),
        }
      : {}),
  };
}

export interface PlayerRatingReport {
  /** `position_rating` as the model reads it. */
  field: Record<string, unknown>;
  /** The rating of the player's own group; absent when unrated. */
  primary?: PlayerRating;
}

/** Null when the season has no ratings at all, so such a database answers as it always did. */
export async function playerRating(
  db: Db,
  player: {
    player_id: number;
    comp_season: string;
    position_group: PositionGroupId | null;
    minutes: number;
  },
  name: string,
): Promise<PlayerRatingReport | null> {
  if (!(await seasonIsRated(db, player.comp_season))) return null;
  const positionGroup = player.position_group;
  const ratings = ratingGroupsOf(positionGroup).length
    ? await readRatings(db, player.player_id, player.comp_season)
    : [];
  const primary = ratings.find((r) => r.is_primary);
  if (!primary) {
    const reason = await unratedReason({
      db,
      compSeason: player.comp_season,
      positionGroup,
      minutes: player.minutes,
    });
    // The reason names the minutes bar, so the bar has to be a figure that can be cited.
    const bar = ratingGroupsOf(positionGroup).length ? await ratingBar(db, player.comp_season) : 0;
    return {
      field: {
        none: reason,
        ...(player.minutes < bar
          ? { minutes_needed: figure(bar, 'minutes needed for a rating', 'minutes') }
          : {}),
      },
    };
  }
  const other = ratings.find((r) => !r.is_primary);
  return {
    primary,
    field: {
      ...ratingEntry(name, primary),
      ...(primary.between_roles ? { between_roles: true } : {}),
      ...(other ? { other_group: ratingEntry(name, other) } : {}),
    },
  };
}
