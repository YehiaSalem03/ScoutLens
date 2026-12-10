import { describe, expect, it } from 'vitest';
import { BRIDGE_TOLERANCE, bridgeTotal, gdBridge } from './bridge.ts';

describe('gdBridge', () => {
  it('hand case: 60 GF (2 own goals for), 40 GA (1 own goal against), xGF 55.5, xGA 45.25', () => {
    const b = gdBridge({
      gf: 60,
      ga: 40,
      ownGoalsFor: 2,
      ownGoalsAgainst: 1,
      xgFor: 55.5,
      xgAgainst: 45.25,
    });
    expect(b.xgDifference).toBeCloseTo(10.25, 12);
    expect(b.finishing).toBeCloseTo(2.5, 12); // 60 - 2 - 55.5
    expect(b.goalkeepingAndOppositionFinishing).toBeCloseTo(6.25, 12); // 45.25 - (40 - 1)
    expect(b.ownGoals).toBe(1);
    expect(b.goalDifference).toBe(20);
    expect(bridgeTotal(b)).toBeCloseTo(20, 12);
  });

  it('closes to the goal difference for any season (seeded property test)', () => {
    let seed = 20151516;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 500; i++) {
      const gf = Math.floor(rand() * 90);
      const ga = Math.floor(rand() * 90);
      const input = {
        gf,
        ga,
        ownGoalsFor: Math.floor(rand() * Math.min(gf, 5) + 0.999),
        ownGoalsAgainst: Math.floor(rand() * Math.min(ga, 5) + 0.999),
        xgFor: rand() * 100,
        xgAgainst: rand() * 100,
      };
      const b = gdBridge(input);
      expect(Math.abs(bridgeTotal(b) - (gf - ga))).toBeLessThan(BRIDGE_TOLERANCE);
    }
  });
});
