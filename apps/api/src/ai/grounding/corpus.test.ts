import { describe, expect, it } from 'vitest';
import { Corpus, digits, supportsNumerically } from './corpus';

describe('digits', () => {
  it('normalises separators and trailing .0', () => {
    expect(digits('1,234.0 goals')).toEqual(new Set(['1234.0', '1234']));
  });

  it('reads 1,234.50 as one number, not three', () => {
    expect(digits('1,234.50')).toContain('1234.50');
  });

  it('is safe on empty input', () => {
    expect(digits('')).toEqual(new Set());
  });
});

describe('Corpus: formatting is not invention', () => {
  const corpus = Corpus.of({ total: 9925961.5 });

  it.each(['9,925,961.50', '9.93', '9.9', '9925961.5'])(
    'accepts %s as a rendering of 9925961.5',
    (written) => {
      expect(corpus.supports(`Total of ${written}m`)).toBe(true);
    },
  );

  it('accepts a thousands-grouped integer', () => {
    expect(Corpus.of({ minutes: 1234.0 }).supports('played 1,234 minutes')).toBe(true);
  });

  it('accepts a million written in scaled form', () => {
    expect(Corpus.of({ v: 8770000 }).supports('about 8.77 million')).toBe(true);
  });
});

describe('Corpus: rounding is not invention', () => {
  const corpus = Corpus.of({ xg: 13.7549 });

  it('accepts the figure at each precision it rounds to', () => {
    expect(corpus.supports('13.8')).toBe(true);
    expect(corpus.supports('13.75')).toBe(true);
    expect(corpus.supports('13.755')).toBe(true);
  });

  it('rejects a figure that does not round from anything given', () => {
    expect(corpus.introduced('13.9')).toEqual(new Set(['13.9']));
    expect(corpus.introduced('14.2')).toEqual(new Set(['14.2']));
  });

  it('accepts either tie-breaking: 2.5 supports 2 and 3 at zero decimals, and 0.125 supports 0.13 and 0.12', () => {
    expect(Corpus.of({ x: 12.5 }).supports('12')).toBe(true);
    expect(Corpus.of({ x: 12.5 }).supports('13')).toBe(true);
    expect(Corpus.of({ x: 0.125 }).supports('0.13')).toBe(true);
    expect(Corpus.of({ x: 0.125 }).supports('0.12')).toBe(true);
  });

  it('supportsNumerically honours the written precision as the tolerance', () => {
    expect(supportsNumerically('13.7', [13.7549])).toBe(false);
    expect(supportsNumerically('13.8', [13.7549])).toBe(true);
  });
});

describe('Corpus: fraction to percentage', () => {
  it('accepts a 0..1 fraction written as a percentage', () => {
    const corpus = Corpus.of({ conversion: 0.4567 });
    expect(corpus.supports('45.7 per cent')).toBe(true);
    expect(corpus.supports('46%')).toBe(true);
  });

  it('does not licence a percentage for a value above 1', () => {
    expect(Corpus.of({ x: 1.5 }).supports('150')).toBe(false);
  });
});

describe('Corpus: arithmetic is rejected', () => {
  const corpus = Corpus.of({ shots_on_target: 37, shots: 129 });

  it('rejects a ratio the payload did not contain', () => {
    // 37 / 129 = 28.7%: a derived figure, which must be computed before the model runs.
    // The integer part (28) is reported too: digits() emits it so 12.34 can support "12".
    expect(corpus.introduced('Roughly 28.7% of shots were on target')).toContain('28.7');
  });

  it('rejects a sum', () => {
    expect(corpus.introduced('166 shots in total')).toEqual(new Set(['166']));
  });

  it('accepts the ratio once it is in the payload', () => {
    expect(corpus.merge({ on_target_pct: 28.7 }).supports('28.7% were on target')).toBe(true);
  });
});

describe('Corpus: small integers and structure', () => {
  /** No evidence: only the always-allowed small integers pass. */
  const EMPTY_CORPUS = Corpus.of();

  it('lets small integers through without evidence', () => {
    expect(EMPTY_CORPUS.supports('two of the 5 teams, 10 in all, 100 per cent')).toBe(true);
  });

  it('rejects an invented figure against empty evidence', () => {
    expect(EMPTY_CORPUS.introduced('scored 23 goals')).toEqual(new Set(['23']));
  });

  it('reads numbers nested in dicts, lists and strings', () => {
    const corpus = Corpus.of({
      rows: [{ label: 'Match 31', value: 47.5 }],
      note: 'ranked 17th of 20',
    });
    expect(corpus.supports('31 and 47.5 and 17 and 20')).toBe(true);
  });

  it('ignores null, undefined and booleans in payloads', () => {
    expect(() => Corpus.of(null, undefined, { a: null, b: true })).not.toThrow();
  });

  it('merge unions evidence without mutating the original', () => {
    const a = Corpus.of({ x: 77 });
    const b = a.merge({ y: 88 });
    expect(a.supports('88')).toBe(false);
    expect(b.supports('77 and 88')).toBe(true);
  });
});
