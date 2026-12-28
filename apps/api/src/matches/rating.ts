/**
 * The ScoutLens match rating: a transparent 0-10 score for one player in one match.
 *
 * A pure function over the match counts the stats endpoint already holds. It returns the
 * components next to the result so a screen can show "how this was built". The weights are a
 * design choice, not fitted to results, and the methodology says so (docs/METRICS.md).
 */
import {
  ratingFromCounts,
  type PositionGroupId,
  type RatingCounts,
  type MatchRatingPart,
} from '@scoutlens/shared';

export type RatingPart = MatchRatingPart;

export interface RatingInput extends Required<RatingCounts> {
  position_group: PositionGroupId | null;
  minutes: number;
}

export interface MatchRating {
  rating: number | null;
  rating_parts: RatingPart[];
}

export function matchRating(input: RatingInput): MatchRating {
  const { rating, parts } = ratingFromCounts(input, input.position_group, input.minutes);
  return { rating, rating_parts: parts };
}
