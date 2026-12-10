import { describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import type { PlayerCtx } from './context';
import { buildGameState } from './game-state-card';
import { reliableOf } from './key-metrics-table';

type Row = { state: string; metric_id: string; minutes: number; per90: number | null };

function ctxWith(rows: Row[], positionGroup: PlayerCtx['positionGroup'] = 'ST'): PlayerCtx {
  const db = { all: async () => rows } as unknown as Db;
  return {
    db,
    playerId: 7,
    name: 'X',
    compSeason: '2/27',
    positionGroup,
    minutes: 1800,
  } as PlayerCtx;
}

const mins = { winning: 500, drawing: 900, losing: 400 };
const full = (metric: string, per90s: Record<string, number | null>): Row[] =>
  Object.entries(per90s).map(([state, per90]) => ({
    state,
    metric_id: metric,
    minutes: mins[state as keyof typeof mins],
    per90,
  }));

describe('buildGameState', () => {
  it('lays out minutes first, then each applicable metric across the three states', async () => {
    const card = (
      await buildGameState(ctxWith(full('np_shots', { winning: 1.234, drawing: 2, losing: 3.5 })))
    )
      .asSnapshot()
      .toCard();
    expect(card.id).toBe('game_state');
    expect(card.rows[0]).toMatchObject({
      metric_id: 'minutes',
      winning: 500,
      drawing: 900,
      losing: 400,
    });
    expect(card.rows[1]).toMatchObject({
      metric_id: 'np_shots',
      winning: 1.23,
      drawing: 2,
      losing: 3.5,
    });
    expect(card.caveats.join(' ')).toMatch(/context, not as quality/);
    // Every state clears the bar here, so there is no small-sample caveat.
    expect(card.caveats.join(' ')).not.toMatch(/Small sample/);
  });

  it('names a state under the minutes bar in the caveat', async () => {
    const rows = full('np_shots', { winning: 1, drawing: 2, losing: 3 }).map((r) =>
      r.state === 'losing' ? { ...r, minutes: 60 } : r,
    );
    const card = (await buildGameState(ctxWith(rows))).asSnapshot().toCard();
    expect(card.caveats[0]).toMatch(/Small sample: losing \(60 min\) is under 180 minutes/);
  });

  it('explains an empty card instead of leaving it blank', async () => {
    const none = (await buildGameState(ctxWith([]))).asSnapshot().toCard();
    expect(none.has_data).toBe(false);
    expect(none.empty_reason).toMatch(/No game-state split/);
    const gk = (await buildGameState(ctxWith([], 'GK'))).asSnapshot().toCard();
    expect(gk.empty_reason).toMatch(/No game-state split/);
    const noGroup = (await buildGameState(ctxWith([], null))).asSnapshot().toCard();
    expect(noGroup.empty_reason).toBeTruthy();
  });
});

describe('reliableOf', () => {
  it('compares the player minutes with the minutes needed', () => {
    expect(reliableOf({ r_half: 0.8, minutes_to_reliable: 900 }, 1000)).toBe(true);
    expect(reliableOf({ r_half: 0.8, minutes_to_reliable: 900 }, 600)).toBe(false);
  });

  it('is false when the metric is no more stable than noise, and null when it was not measured', () => {
    expect(reliableOf({ r_half: -0.2, minutes_to_reliable: null }, 3000)).toBe(false);
    expect(reliableOf({ r_half: null, minutes_to_reliable: null }, 3000)).toBeNull();
    expect(reliableOf({}, 3000)).toBeNull();
  });
});
