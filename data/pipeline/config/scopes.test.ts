import { describe, expect, it } from 'vitest';
import { DEFAULT_SCOPE, SCOPE_NAMES, resolveScope, specId } from './scopes.ts';

describe('scopes', () => {
  it('defaults to pl1516, never a larger scope', () => {
    expect(DEFAULT_SCOPE).toBe('pl1516');
    expect(resolveScope().name).toBe('pl1516');
    expect(resolveScope('').name).toBe('pl1516');
  });

  it('pl1516 is Premier League 2015/16 with 380 expected matches', () => {
    const scope = resolveScope('pl1516');
    expect(scope.compSeasons.map(specId)).toEqual(['2_27']);
    expect(scope.compSeasons[0]?.expectedMatches).toBe(380);
  });

  it('big4 adds three leagues (1,520 claimed) and full adds both tournaments', () => {
    const big4 = resolveScope('big4_1516');
    expect(big4.compSeasons.map(specId)).toEqual(['2_27', '11_27', '12_27', '7_27']);
    expect(big4.compSeasons.reduce((n, c) => n + c.expectedMatches, 0)).toBe(1520);
    const full = resolveScope('full');
    expect(full.compSeasons.map((c) => c.kind)).toEqual([
      'league',
      'league',
      'league',
      'league',
      'tournament',
      'tournament',
    ]);
    expect(full.compSeasons.at(-1)?.expectedMatches).toBe(64);
  });

  it('the type test scope is the three other leagues, and never the default', () => {
    const scope = resolveScope('types_test_1516');
    expect(scope.compSeasons.map(specId)).toEqual(['11_27', '12_27', '7_27']);
    expect(scope.source).toBe('statsbomb-open');
    expect(DEFAULT_SCOPE).not.toBe('types_test_1516');
  });

  it('fixture A has one competition and fixture B has two', () => {
    expect(resolveScope('fixture', 'a').compSeasons).toHaveLength(1);
    expect(resolveScope('fixture', 'b').compSeasons).toHaveLength(2);
    expect(resolveScope('fixture').source).toBe('fixture');
  });

  it('rejects an unknown name instead of falling back to a larger scope', () => {
    expect(() => resolveScope('big4')).toThrow(/unknown scope "big4"/);
    expect(SCOPE_NAMES).toContain('pl1516');
  });

  it('every competition-season explains why it is in scope', () => {
    for (const name of SCOPE_NAMES) {
      for (const c of resolveScope(name).compSeasons)
        expect(c.provenance.length).toBeGreaterThan(10);
    }
  });
});
