import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHRINKAGE_EXPORT_DIR } from '../../apply-models/shrinkage.ts';
import type { GroupPrior } from '../../apply-models/shrinkage.ts';
import { poolPercentile, posterior } from './shrinkage.ts';
import {
  betaI,
  betaQuantile,
  gammaP,
  gammaQuantile,
  lnGamma,
  normalQuantile,
} from './stats-math.ts';

interface Case {
  family: 'gamma' | 'beta' | 'normal';
  prior: Record<string, number>;
  data: Record<string, number>;
  mean: number;
  lo: number;
  hi: number;
  sd: number;
}

describe('stats-math', () => {
  it('matches known values', () => {
    expect(lnGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(lnGamma(0.5)).toBeCloseTo(0.5 * Math.log(Math.PI), 12);
    expect(gammaP(1, 2)).toBeCloseTo(1 - Math.exp(-2), 12);
    expect(betaI(2, 3, 0.4)).toBeCloseTo(0.5248, 4);
    expect(normalQuantile(0.9)).toBeCloseTo(1.2815515655446004, 9);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
  });

  it('inverts the CDFs', () => {
    expect(gammaP(3.7, gammaQuantile(0.1, 3.7))).toBeCloseTo(0.1, 10);
    expect(betaI(0.4, 9, betaQuantile(0.9, 0.4, 9))).toBeCloseTo(0.9, 10);
  });
});

describe('posteriors against the scipy parity fixture', () => {
  it('reproduces every case to 1e-6', async () => {
    const fixture = JSON.parse(
      await readFile(join(SHRINKAGE_EXPORT_DIR, 'parity.json'), 'utf8'),
    ) as {
      level: number;
      cases: Case[];
    };
    expect(fixture.cases.length).toBeGreaterThan(8);
    for (const c of fixture.cases) {
      const got = posterior(c.family, c.prior as unknown as GroupPrior, c.data, fixture.level);
      const tol = (want: number): number => 1e-6 * Math.max(1, Math.abs(want));
      expect(Math.abs(got.mean - c.mean)).toBeLessThan(tol(c.mean));
      expect(Math.abs(got.lo - c.lo)).toBeLessThan(tol(c.lo));
      expect(Math.abs(got.hi - c.hi)).toBeLessThan(tol(c.hi));
      expect(Math.abs(got.sd - c.sd)).toBeLessThan(tol(c.sd));
    }
  });
});

describe('shrinkage behaviour', () => {
  const prior: GroupPrior = { alpha: 4, beta: 8, phi: 1, n: 50 };

  it('pulls a thin sample towards the prior and widens its interval', () => {
    const thin = posterior('gamma', prior, { y: 3, e: 1 }, 0.8);
    const long = posterior('gamma', prior, { y: 30, e: 10 }, 0.8);
    // Same raw rate (3 per 90); the prior mean is 0.5 per 90.
    expect(thin.mean).toBeLessThan(long.mean);
    expect(long.mean).toBeLessThan(3);
    expect((thin.hi - thin.lo) / thin.mean).toBeGreaterThan((long.hi - long.lo) / long.mean);
    expect(thin.lo).toBeLessThan(thin.mean);
    expect(thin.mean).toBeLessThan(thin.hi);
  });

  it('keeps the interval ordered for a rate and a signed metric', () => {
    const rate = posterior('beta', { a: 40, b: 12, deff: 1.2, n: 50 }, { k: 6, n: 10 }, 0.8);
    expect(rate.lo).toBeLessThan(rate.mean);
    expect(rate.hi).toBeGreaterThan(rate.mean);
    const signed = posterior(
      'normal',
      { mu: 0, tau2: 0.04, n: 50 },
      { r: 0.6, s2: 0.2, e: 3 },
      0.8,
    );
    expect(signed.mean).toBeGreaterThan(0);
    expect(signed.mean).toBeLessThan(0.6);
  });
});

describe('poolPercentile', () => {
  const pool = Float64Array.from([1, 2, 3, 4, 5]);
  it('reads higher-better and lower-better the way the raw percentile does', () => {
    expect(poolPercentile(pool, 3.5, 'higher_better', 5)).toBeCloseTo(60);
    expect(poolPercentile(pool, 3.5, 'lower_better', 5)).toBeCloseTo(40);
    expect(poolPercentile(pool, 3, 'higher_better', 5)).toBeCloseTo(50);
  });
  it('is null under the minimum pool size', () => {
    expect(poolPercentile(pool, 3, 'higher_better', 6)).toBeNull();
  });
});
