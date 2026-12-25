import { describe, expect, it } from 'vitest';
import { ARCHETYPES, archetypeById } from './archetypes';
import { metricById } from './metrics-catalog';

describe('archetype presets', () => {
  it('offers the fourteen agreed types with unique ids', () => {
    expect(ARCHETYPES.map((a) => a.id)).toEqual([
      'ball-playing-centre-back',
      'aerial-stopper',
      'creative-full-back',
      'defend-first-full-back',
      'press-resistant-midfielder',
      'ball-winning-midfielder',
      'deep-playmaker',
      'chance-creating-midfielder',
      'ball-carrying-winger',
      'chance-creating-attacker',
      'goal-scoring-attacker',
      'poacher',
      'pressing-forward',
      'creative-striker',
    ]);
    expect(archetypeById('poacher')?.position).toBe('ST');
    expect(archetypeById('target-man')).toBeUndefined();
  });

  it.each([
    [
      'aerial-stopper',
      'CB',
      'aerial_win_pct:3 aerials_won:2 blocks:2 tackle_win_pct:1 dribbled_past:1',
    ],
    [
      'defend-first-full-back',
      'FB',
      'tackles_won:3 interceptions:2 tackle_win_pct:2 dribbled_past:1 blocks:1',
    ],
    [
      'deep-playmaker',
      'DM_CM',
      'progressive_passes:3 passes_into_final_third:2 xt_added:2 switches:1 pass_completion_pct:1',
    ],
    [
      'chance-creating-midfielder',
      'DM_CM',
      'xa:3 key_passes:2 passes_into_box:2 progressive_carries:1',
    ],
    ['chance-creating-attacker', 'AM_W', 'xa:3 key_passes:3 passes_into_box:2 xt_added:1'],
    ['goal-scoring-attacker', 'AM_W', 'npxg:3 np_goals:2 box_touches:2 np_shots:1'],
    ['creative-striker', 'ST', 'xa:3 key_passes:2 npxg:2 passes_into_box:1'],
  ])('%s has the approved position and weights, and no floors', (id, position, weights) => {
    const a = archetypeById(id);
    expect(a?.position).toBe(position);
    expect(a?.weights.map((w) => `${w.metric_id}:${w.weight}`).join(' ')).toBe(weights);
    expect(a?.thresholds).toEqual([]);
  });

  for (const a of ARCHETYPES) {
    describe(a.label, () => {
      it('uses only metrics that apply to its position group and are not neutral', () => {
        for (const id of [...a.weights, ...a.thresholds].map((c) => c.metric_id)) {
          const m = metricById(id);
          expect(m, id).toBeDefined();
          expect(m?.groups, id).toContain(a.position);
          expect(m?.polarity, id).not.toBe('neutral');
        }
      });

      it('keeps within the search limits and explains every weight', () => {
        expect(a.weights.length).toBeGreaterThan(0);
        expect(a.weights.length).toBeLessThanOrEqual(6);
        expect(a.thresholds.length).toBeLessThanOrEqual(6);
        expect(new Set(a.weights.map((w) => w.metric_id)).size).toBe(a.weights.length);
        for (const w of a.weights) {
          expect([1, 2, 3]).toContain(w.weight);
          expect(w.reason.trim()).not.toBe('');
        }
        for (const t of a.thresholds) {
          expect(t.min).toBeGreaterThanOrEqual(0);
          expect(t.min).toBeLessThanOrEqual(99);
        }
      });

      it('has a description, a minutes bar and a provenance line', () => {
        expect(a.description.trim()).not.toBe('');
        expect(a.minMinutes).toBeGreaterThan(0);
        expect(a.provenance).toBe('ScoutLens definition');
      });
    });
  }
});
