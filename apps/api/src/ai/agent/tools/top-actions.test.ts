import { describe, expect, it, vi } from 'vitest';
import { TUNABLES } from '@scoutlens/shared';
import { topActionsTool } from './top-actions';
import type { AgentDeps } from './types';

const action = (i: number) => ({
  event_id: `e${i}`,
  match_id: 1,
  idx: i,
  minute: 10 + i,
  action_type: 'carry',
  action_group: 'carry',
  vaep: 0.4 - i * 0.01,
  offensive: 0.3,
  defensive: 0.1,
  x: 80,
  y: 40,
  opponent: 'Rivals FC',
});

function deps(found: unknown[]) {
  const topActions = vi.fn(async () => found);
  return {
    deps: {
      players: {
        header: async () => ({
          player_id: 7,
          name: 'Alex Example',
          position_group: 'AM_W',
          role_label: null,
          comp_season: '9001_1',
        }),
        topActions,
      },
    } as unknown as AgentDeps,
    topActions,
  };
}

describe('top_actions', () => {
  it('returns ranked rows with the kind, opponent and minute and no ids or coordinates', async () => {
    const { deps: d, topActions } = deps([action(0), action(1)]);
    const out = await topActionsTool.run({ player_id: 7 }, d);
    expect(topActions).toHaveBeenCalledWith(7, 5, '9001_1');
    const rows = out.cards[0]?.rows ?? [];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      label: 'Carry against Rivals FC, minute 10',
      value: 0.4,
      unit: 'VAEP',
      rank: 1,
    });
    for (const r of rows) expect(Object.keys(r)).not.toContain('x');
  });

  it('is capped by the schema and by the row slice, and says when there is none', async () => {
    const schema = topActionsTool.schema as { parse(v: unknown): unknown };
    expect(() =>
      schema.parse({ player_id: 7, limit: TUNABLES.player.topActions.value + 1 }),
    ).toThrow();
    const many = Array.from({ length: 20 }, (_, i) => action(i));
    const out = await topActionsTool.run({ player_id: 7 }, deps(many).deps);
    expect(out.cards[0]?.rows.length).toBeLessThanOrEqual(TUNABLES.player.topActions.value);
    await expect(topActionsTool.run({ player_id: 7 }, deps([]).deps)).rejects.toThrow(
      /no valued actions/,
    );
  });
});
