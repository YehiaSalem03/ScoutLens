import { describe, expect, it } from 'vitest';
import { ARCHETYPES, archetypeById } from './archetypes';
import { metricById } from './metrics-catalog';

describe('archetype presets', () => {
  it('offers the seven agreed profiles with unique ids', () => {
    expect(ARCHETYPES.map((a) => a.id)).toEqual([
      'ball-playing-centre-back',
      'creative-full-back',
      'press-resistant-midfielder',
      'ball-winning-midfielder',
      'ball-carrying-winger',
      'poacher',
      'pressing-forward',
    ]);
    expect(archetypeById('poacher')?.position).toBe('ST');
    expect(archetypeById('target-man')).toBeUndefined();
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
