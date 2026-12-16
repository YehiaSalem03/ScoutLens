import { describe, expect, it, vi } from 'vitest';
import { SHOT_EXPLANATION_LIMIT, parseShotWhy } from '../../../players/players.service';
import { explainShotTool } from './explain-shot';
import type { AgentDeps } from './types';

const why = [
  { f: 'distance', label: 'Distance to goal', v: 9.7, c: 0.46 },
  { f: 'body_part', label: 'Body part', v: 'Head', c: -0.4 },
  { f: 'gk_distance', label: 'Goalkeeper distance', v: 6.7, c: 0.34 },
];

function deps(
  shots: unknown[] = [
    { match_id: 1, minute: 34, outcome: 'Goal', is_goal: true, xg: 0.31, xgot: 0.6, why },
  ],
) {
  const shotExplanations = vi.fn(async () => shots);
  return {
    deps: {
      players: {
        header: async () => ({
          player_id: 7,
          name: 'Alex Example',
          position_group: 'ST',
          role_label: null,
          comp_season: '9001_1',
        }),
        shotExplanations,
      },
    } as unknown as AgentDeps,
    shotExplanations,
  };
}

describe('explain_shot', () => {
  it('turns the reasons into rows with no digits in any label', async () => {
    const { deps: d } = deps();
    const out = await explainShotTool.run({ player_id: 7 }, d);
    const [card] = out.cards;
    expect(card?.rows).toHaveLength(4);
    for (const row of card?.rows ?? []) expect(String(row['label'])).not.toMatch(/\d/);
    // exp(0.46) = 1.58, exp(-0.4) = 0.67: the odds multiplier, not the raw log-odds.
    expect(card?.rows.map((r) => r['value'])).toEqual([0.31, 1.58, 0.67, 1.4]);
    expect(out.entities[0]).toMatchObject({ kind: 'player', id: 7 });
  });

  it('asks for one shot by default, never more than the cap, and says when there is none', async () => {
    const { deps: d, shotExplanations } = deps();
    await explainShotTool.run({ player_id: 7 }, d);
    expect(shotExplanations).toHaveBeenCalledWith(7, 'biggest_chance', 1, '9001_1');
    expect(SHOT_EXPLANATION_LIMIT).toBe(3);
    expect(() =>
      (explainShotTool.schema as { parse(v: unknown): unknown }).parse({ player_id: 7, limit: 9 }),
    ).toThrow();
    await expect(explainShotTool.run({ player_id: 7 }, deps([]).deps)).rejects.toThrow(
      /no explainable shots/,
    );
  });
});

describe('parseShotWhy', () => {
  it('reads the stored JSON and treats anything else as no explanation', () => {
    expect(parseShotWhy(JSON.stringify({ base: 0.06, top: why }))).toHaveLength(3);
    expect(parseShotWhy(null)).toBeNull();
    expect(parseShotWhy('{broken')).toBeNull();
    expect(parseShotWhy('{"top": 3}')).toBeNull();
  });
});
