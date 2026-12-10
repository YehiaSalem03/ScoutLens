import { describe, expect, it } from 'vitest';
import type { FactLine } from './card-facts';
import { confidenceOf, consideredOf, sentencesOf } from './narrate';

const line = (id: string, over: Partial<FactLine> = {}): FactLine => ({
  id,
  kind: 'number',
  label: `Metric ${id}`,
  display: id,
  ...over,
});

describe('sentencesOf', () => {
  it("splits on sentence ends and lists each sentence's cited facts once", () => {
    expect(sentencesOf('{f1} leads on {f2} and {f2}. It is {f3}!')).toEqual([
      { text: '{f1} leads on {f2} and {f2}.', fact_ids: ['f1', 'f2'] },
      { text: 'It is {f3}!', fact_ids: ['f3'] },
    ]);
  });

  it('keeps a decimal inside one sentence and gives computed text no citations', () => {
    expect(sentencesOf('Scored 0.42 per 90. Next.')).toEqual([
      { text: 'Scored 0.42 per 90.', fact_ids: [] },
      { text: 'Next.', fact_ids: [] },
    ]);
    expect(sentencesOf('   ')).toEqual([]);
  });
});

describe('consideredOf', () => {
  it('skips the subject, puts cited figures first and caps the list', () => {
    const lines = [
      line('f1', { kind: 'player' }),
      ...Array.from({ length: 20 }, (_, i) => line(`f${i + 2}`)),
    ];
    const out = consideredOf(lines, new Set(['f15']), 'f1');
    expect(out).toHaveLength(12);
    expect(out[0]).toEqual({ id: 'f15', label: 'Metric f15', display: 'f15' });
    expect(out.map((c) => c.id)).not.toContain('f1');
  });
});

describe('confidenceOf', () => {
  const lines = [
    line('f1'),
    line('f2', { band: 'good' }),
    line('f3', { band: 'average', low_sample: true }),
  ];

  it('is low_sample when a cited figure is, even if others are rated', () => {
    expect(confidenceOf(lines, new Set(['f2', 'f3']), 'f1').confidence).toBe('low_sample');
  });

  it('ignores a low-sample figure the text does not cite', () => {
    expect(confidenceOf(lines, new Set(['f2']), 'f1').confidence).toBe('ok');
  });

  it('is not_rated when nothing in scope has a band, and judges all figures when none is cited', () => {
    expect(confidenceOf([line('f1'), line('f2')], new Set(['f2']), 'f1').confidence).toBe(
      'not_rated',
    );
    expect(confidenceOf(lines, new Set(), 'f1').confidence).toBe('low_sample');
    expect(confidenceOf([line('f1')], new Set(), 'f1').confidence).toBe('not_rated');
  });
});
