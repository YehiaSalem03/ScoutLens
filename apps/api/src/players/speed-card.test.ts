import { describe, expect, it } from 'vitest';
import type { PlayerSpeed } from '../ball-speed/ball-speed.math';
import type { PlayerCtx } from './context';
import { buildSpeedOnBall } from './speed-card';

const none: PlayerSpeed = { runs: 40, profiled: true, figure: null, z: null, scaled: null };

const card = async (speed: Partial<PlayerSpeed>, group: PlayerCtx['positionGroup'] = 'ST') =>
  (
    await buildSpeedOnBall({
      positionGroup: group,
      compSeason: '2_27',
      ballSpeed: async () => ({ ...none, ...speed }),
    } as PlayerCtx)
  ).toCard();

describe('speed on the ball card', () => {
  it('gives the percentile, the runs and the pool, and nothing else', async () => {
    const built = await card({ figure: { percentile: 97, runs: 87, pool_size: 31 } });
    expect(built.rows).toEqual([
      {
        metric_id: 'speed_on_ball',
        label: 'Speed on the ball',
        percentile: 97,
        runs: 87,
        pool_size: 31,
        pool_label: '31 strikers',
      },
    ]);
  });

  it('says why there is no figure', async () => {
    expect((await card({ runs: 19 })).empty_reason).toBe('Too few runs with the ball to say.');
    expect((await card({}, 'GK')).empty_reason).toMatch(/goalkeepers/);
    expect((await card({ profiled: false })).empty_reason).toMatch(/similarity profile/);
    expect((await card({})).empty_reason).toBe(
      'Too few strikers have enough runs to rank this against.',
    );
  });
});
