/**
 * The position ratings: which stats rate a centre-back, a holding midfielder (6) and a box-to-box or
 * playmaking midfielder (8), and how much each counts.
 *
 * Design position: the weights are football judgement, fixed before the real build and not fitted to any
 * result, so each one carries its reason. They live only here. The pipeline reads this file by relative
 * path under plain Node, so it may import types only.
 */
import type { PositionGroupId } from './metrics-catalog';

export const RATING_GROUPS = ['CB', 'MID6', 'MID8'] as const;
export type RatingGroupId = (typeof RATING_GROUPS)[number];

export type RatingPartId = 'overall' | 'defending' | 'on_ball';

export interface RatingWeight {
  metric_id: string;
  weight: number;
  /** Which way is good in this rating, which can differ from the catalog's polarity. */
  direction: 'higher_better' | 'lower_better';
  reason: string;
}

export interface RatingPart {
  id: RatingPartId;
  label: string;
  /** This part's share of the score; the shares of a rating add up to 1. */
  share: number;
  weights: readonly RatingWeight[];
}

export interface Rating {
  group: RatingGroupId;
  label: string;
  positionGroup: PositionGroupId;
  parts: readonly RatingPart[];
}

/** A midfielder is between roles when nearer distance / other distance is at least this. */
export const BETWEEN_ROLES_RATIO = 0.75;

const more = (metric_id: string, weight: number, reason: string): RatingWeight => ({
  metric_id,
  weight,
  direction: 'higher_better',
  reason,
});
const fewer = (metric_id: string, weight: number, reason: string): RatingWeight => ({
  metric_id,
  weight,
  direction: 'lower_better',
  reason,
});

export const RATINGS: Readonly<Record<RatingGroupId, Rating>> = {
  CB: {
    group: 'CB',
    label: 'Centre-back',
    positionGroup: 'CB',
    parts: [
      {
        id: 'defending',
        label: 'Defending',
        share: 0.8,
        weights: [
          more('interceptions', 4, 'Reading a pass and cutting it out is central to the job.'),
          more('aerials_won', 3, 'Centre-backs deal with most of the high balls into their area.'),
          more('aerial_win_pct', 3, 'Winning the header matters as much as how often one comes.'),
          more('tackles_won', 3, 'Takes the ball off an attacker directly.'),
          more('clearances', 2, 'Removes danger, though a team under pressure makes more of them.'),
          more('blocks', 2, 'Stops shots and passes on their way to goal.'),
          fewer('dribbled_past', 2, 'Being beaten by a dribble leaves the goal exposed.'),
          more(
            'tackle_win_pct',
            1,
            'Counts least because centre-backs make too few tackles for a steady rate.',
          ),
        ],
      },
      {
        id: 'on_ball',
        label: 'On the ball',
        share: 0.2,
        weights: [
          more('progressive_passes', 4, 'Passing forward is how a centre-back starts attacks.'),
          more('progressive_carries', 1, 'Running the ball forward helps, but is a smaller part.'),
        ],
      },
    ],
  },
  MID6: {
    group: 'MID6',
    label: 'Holding midfielder (6)',
    positionGroup: 'DM_CM',
    parts: [
      {
        id: 'overall',
        label: 'Rating',
        share: 1,
        weights: [
          more('tackles_won', 4, 'Winning the ball in front of the defence is the core job.'),
          more('interceptions', 4, 'Cutting out passes protects the defence.'),
          more('ball_recoveries', 4, 'Picking up loose balls keeps attacks from restarting.'),
          fewer('dribbled_past', 2, 'Being beaten by a dribble opens the way to the defence.'),
          more('progressive_passes', 2, 'Moves the ball on once it has been won.'),
          more('aerials_won', 1, 'High balls in midfield count, but are a smaller part.'),
          more(
            'pass_completion_pct',
            1,
            'Keeping the ball matters, but depends a lot on the team.',
          ),
        ],
      },
    ],
  },
  MID8: {
    group: 'MID8',
    label: 'Box-to-box or playmaker (8)',
    positionGroup: 'DM_CM',
    parts: [
      {
        id: 'overall',
        label: 'Rating',
        share: 1,
        weights: [
          more('progressive_passes', 4, 'Passing forward is the core of the job.'),
          more('xt_added', 4, 'Measures how much passes and carries move play into danger.'),
          more('xa', 3, 'Shows the quality of the chances set up for others.'),
          more('key_passes', 2, 'Shows how often a pass leads to a shot.'),
          more('progressive_carries', 2, 'Running the ball forward breaks lines.'),
          more('npxg', 2, 'An 8 is expected to get into positions to score.'),
          more('tackles_won', 2, 'An 8 also has to win the ball back.'),
          more('ball_recoveries', 2, 'Picking up loose balls is part of covering both boxes.'),
        ],
      },
    ],
  },
};

/** Every metric a rating reads, in the order of its parts and weights. */
export function ratingMetricIds(group: RatingGroupId): string[] {
  return RATINGS[group].parts.flatMap((part) => part.weights.map((w) => w.metric_id));
}
