/**
 * The profile's speed on the ball: one percentile and what it rests on, never a speed. It says why
 * when there is none, because a goalkeeper, a player who rarely carries the ball and one without a
 * similarity profile are different answers.
 */
import { BALL_SPEED } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';
import { groupPoolLabel, GROUP_PLURALS } from './rating-card';

export async function buildSpeedOnBall(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: BALL_SPEED.id,
    title: BALL_SPEED.label,
    type: 'percentile_bars' as const,
    subtitle:
      'How quickly he runs with the ball, as a percentile within the position group; not top speed, and nothing about runs without the ball',
  };
  const meta = { position_group: ctx.positionGroup, comp_season: ctx.compSeason };
  const empty = (emptyReason: string, runs?: number) =>
    new CardBuilder({
      ...base,
      meta: { ...meta, ...(runs !== undefined && { runs }) },
      emptyReason,
    });
  const group = ctx.positionGroup;
  if (!group) return empty('The player has no position group in this competition-season.');
  if (group === 'GK') return empty('Speed on the ball is not measured for goalkeepers.');

  const speed = await ctx.ballSpeed();
  if (speed.runs < BALL_SPEED.minCarries) {
    return empty('Too few runs with the ball to say.', speed.runs);
  }
  if (!speed.figure) {
    return empty(
      speed.profiled
        ? `Too few ${GROUP_PLURALS[group]} have enough runs to rank this against.`
        : 'Speed on the ball is ranked among players with a similarity profile, which this player does not have.',
      speed.runs,
    );
  }
  const { percentile, runs, pool_size } = speed.figure;
  return new CardBuilder({
    ...base,
    rows: [
      {
        metric_id: BALL_SPEED.id,
        label: BALL_SPEED.label,
        percentile,
        runs,
        pool_size,
        pool_label: groupPoolLabel(group, pool_size),
      },
    ],
    meta,
  });
}
