import { METRICS_CATALOG } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { CARD_TERMS, GLOSSARY, glossaryEntry } from './glossary';

describe('glossary', () => {
  it('has an entry for every metric in the catalog, stating its polarity', () => {
    for (const m of METRICS_CATALOG) {
      const entry = glossaryEntry(m.id);
      expect(entry, m.id).toBeDefined();
      expect(entry?.short.length, m.id).toBeGreaterThan(20);
      expect(entry?.short, m.id).toContain(m.polarityProvenance);
      const phrase =
        m.polarity === 'higher_better'
          ? 'Higher is better'
          : m.polarity === 'lower_better'
            ? 'Lower is better'
            : 'Neither high nor low';
      expect(entry?.short, m.id).toContain(phrase);
    }
  });

  it.each([
    'xg',
    'npxg',
    'xa',
    'xt',
    'ppda',
    'xpts',
    'xgd',
    'per90',
    'percentile',
    'field_tilt',
    'directness',
    'progressive_pass',
    'progressive_carry',
  ])('defines %s', (key) => {
    expect(GLOSSARY[key]?.short.length).toBeGreaterThan(20);
  });

  it('only points card titles at terms that exist', () => {
    for (const term of Object.values(CARD_TERMS)) expect(GLOSSARY[term], term).toBeDefined();
  });
});
