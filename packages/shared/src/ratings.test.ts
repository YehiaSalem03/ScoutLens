import { describe, expect, it } from 'vitest';
import { metricById } from './metrics-catalog';
import { BETWEEN_ROLES_RATIO, RATING_GROUPS, RATINGS, ratingMetricIds } from './ratings';

/** The weights of docs/METRICS.md (position ratings), part by part. */
const APPROVED = {
  CB: {
    defending: {
      interceptions: 4,
      aerials_won: 3,
      aerial_win_pct: 3,
      tackles_won: 3,
      clearances: 2,
      blocks: 2,
      dribbled_past: 2,
      tackle_win_pct: 1,
    },
    on_ball: { progressive_passes: 4, progressive_carries: 1 },
  },
  MID6: {
    overall: {
      tackles_won: 4,
      interceptions: 4,
      ball_recoveries: 4,
      dribbled_past: 2,
      progressive_passes: 2,
      aerials_won: 1,
      pass_completion_pct: 1,
    },
  },
  MID8: {
    overall: {
      progressive_passes: 4,
      xt_added: 4,
      xa: 3,
      key_passes: 2,
      progressive_carries: 2,
      npxg: 2,
      tackles_won: 2,
      ball_recoveries: 2,
    },
  },
};

const weights = RATING_GROUPS.flatMap((g) => RATINGS[g].parts.flatMap((p) => p.weights));

describe('ratings', () => {
  it('has the approved weights', () => {
    const got = Object.fromEntries(
      RATING_GROUPS.map((g) => [
        g,
        Object.fromEntries(
          RATINGS[g].parts.map((p) => [
            p.id,
            Object.fromEntries(p.weights.map((w) => [w.metric_id, w.weight])),
          ]),
        ),
      ]),
    );
    expect(got).toEqual(APPROVED);
    expect(BETWEEN_ROLES_RATIO).toBe(0.75);
  });

  it('rates only metrics the catalog has, each once per rating', () => {
    for (const w of weights) expect(metricById(w.metric_id), w.metric_id).toBeDefined();
    for (const g of RATING_GROUPS)
      expect(new Set(ratingMetricIds(g)).size).toBe(ratingMetricIds(g).length);
  });

  it('gives every weight a reason', () => {
    for (const w of weights) {
      expect(w.reason.length, w.metric_id).toBeGreaterThan(20);
      expect(w.reason).not.toMatch(/\b(he|his|proven)\b|more accurate/i);
    }
  });

  it('has shares that add up to 1', () => {
    for (const g of RATING_GROUPS) {
      expect(RATINGS[g].group).toBe(g);
      expect(RATINGS[g].parts.reduce((sum, p) => sum + p.share, 0)).toBeCloseTo(1, 12);
    }
    expect(RATINGS.CB.parts.map((p) => p.share)).toEqual([0.8, 0.2]);
  });

  it('counts only being dribbled past as better when lower', () => {
    const lower = weights.filter((w) => w.direction === 'lower_better').map((w) => w.metric_id);
    expect(new Set(lower)).toEqual(new Set(['dribbled_past']));
  });
});
