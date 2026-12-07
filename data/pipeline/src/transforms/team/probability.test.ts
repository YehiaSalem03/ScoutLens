import { describe, expect, it } from 'vitest';
import {
  expectedPoints,
  outcomeProbs,
  poissonBinomial,
  poissonPmf,
  poissonTotalOutcome,
  shiftGoals,
} from './probability.ts';

describe('poissonBinomial', () => {
  it('is [1] with no shots and [1-p, p] with one', () => {
    expect(poissonBinomial([])).toEqual([1]);
    const d = poissonBinomial([0.3]);
    expect(d[0]).toBeCloseTo(0.7, 12);
    expect(d[1]).toBeCloseTo(0.3, 12);
  });

  it('two shots of 0.5 and 0.2, hand-solved: P(0)=.4 P(1)=.5 P(2)=.1', () => {
    const d = poissonBinomial([0.5, 0.2]);
    expect(d[0]).toBeCloseTo(0.4, 12);
    expect(d[1]).toBeCloseTo(0.5, 12);
    expect(d[2]).toBeCloseTo(0.1, 12);
  });

  it('is a distribution whose mean is the sum of the probabilities', () => {
    const ps = [0.05, 0.4, 0.11, 0.76, 0.02, 0.3, 0.3];
    const d = poissonBinomial(ps);
    expect(d.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(d.reduce((a, p, k) => a + k * p, 0)).toBeCloseTo(
      ps.reduce((a, b) => a + b, 0),
      12,
    );
  });

  it('clamps a probability that drifted outside [0, 1]', () => {
    const d = poissonBinomial([1.0000001, -0.0000001]);
    expect(d.every((p) => p >= 0)).toBe(true);
  });
});

describe('outcomeProbs and expected points', () => {
  it('1 shot vs 1 shot (0.3 vs 0.2), solved by hand: win .24, draw .62, loss .14', () => {
    const p = outcomeProbs(poissonBinomial([0.3]), poissonBinomial([0.2]));
    expect(p.win).toBeCloseTo(0.24, 12);
    expect(p.draw).toBeCloseTo(0.62, 12);
    expect(p.loss).toBeCloseTo(0.14, 12);
    expect(expectedPoints(p)).toBeCloseTo(3 * 0.24 + 0.62, 12);
    const q = outcomeProbs(poissonBinomial([0.2]), poissonBinomial([0.3]));
    expect(expectedPoints(q)).toBeCloseTo(3 * 0.14 + 0.62, 12);
  });

  it('an own goal is a certain extra goal for its beneficiary', () => {
    // A: no shots but one own goal credited; B: one 0.5 shot. A wins when B misses, draws when B scores.
    const p = outcomeProbs(shiftGoals(poissonBinomial([]), 1), poissonBinomial([0.5]));
    expect(p).toEqual({ win: 0.5, draw: 0.5, loss: 0 });
    expect(expectedPoints(p)).toBe(2);
  });
});

describe('Poisson-on-total comparison', () => {
  it('sums to 1 and is symmetric for equal means', () => {
    const p = poissonTotalOutcome(1.4, 1.4, 20);
    expect(p.win + p.draw + p.loss).toBeCloseTo(1, 10);
    expect(p.win).toBeCloseTo(p.loss, 12);
  });

  it('pmf of lambda 0 is all mass on 0 goals; the tail is folded, not dropped', () => {
    expect(poissonPmf(0, 5)).toEqual([1, 0, 0, 0, 0, 0]);
    const folded = poissonPmf(30, 5);
    expect(folded.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  it('differs from the exact answer when xG is spread over many small shots', () => {
    const shots = new Array<number>(10).fill(0.1);
    const exact = outcomeProbs(poissonBinomial(shots), poissonBinomial([]));
    const pois = poissonTotalOutcome(1, 0, 20);
    // Binomial(10, 0.1) has less variance than Poisson(1): P(0 goals) .349 vs .368.
    expect(exact.loss + exact.draw).toBeCloseTo(0.9 ** 10, 12);
    expect(pois.draw).toBeCloseTo(Math.exp(-1), 10);
    expect(pois.draw).not.toBeCloseTo(exact.draw, 3);
  });
});
