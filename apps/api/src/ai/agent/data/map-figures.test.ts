import type { Card } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { mapFigures, mapKind } from './map-figures';

const card = (rows: Record<string, unknown>[], truncated = false) =>
  ({ rows, meta: { truncated } }) as unknown as Card;
const read = (id: string, rows: Record<string, unknown>[]) =>
  Object.fromEntries((mapFigures(id, card(rows)) ?? []).map((r) => [r.label, r.value]));

describe('mapFigures', () => {
  it('counts where the shots came from, with penalties apart', () => {
    const out = read('shot_map', [
      { x: 110, y: 40, xg: 0.5, is_goal: true, is_penalty: false, body_part: 'Head' },
      { x: 95, y: 40, xg: 0.1, is_goal: false, is_penalty: false, body_part: 'Left Foot' },
      { x: 108, y: 40, xg: 0.8, is_goal: true, is_penalty: true, body_part: 'Right Foot' },
    ]);
    expect(out).toMatchObject({
      'shots without penalties': 2,
      'goals without penalties': 1,
      'xG per shot without penalties': 0.3,
      'share of shots from inside the box': 50,
      'shots from outside the box': 1,
      'goals from big chances': 1,
      'goals with the head': 1,
      'penalty goals': 1,
    });
  });

  it('splits the touches along and across the pitch', () => {
    const out = read('heatmap', [
      { bx: 20, by: 0, touches: 3 },
      { bx: 2, by: 8, touches: 1 },
    ]);
    expect(out['share of touches in the final third']).toBe(75);
    expect(out['share of touches on the left']).toBe(75);
  });

  it('gives nothing for a map that was cut short or that it does not know', () => {
    expect(mapFigures('shot_map', card([{ x: 1 }], true))).toBeNull();
    expect(mapKind('pass_map')).toBeUndefined();
  });
});
