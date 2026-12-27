import { describe, expect, it } from 'vitest';
import { METRICS_CATALOG } from './metrics-catalog';
import { CARD_TERMS, GLOSSARY, glossaryEntry, lookupGlossary } from './glossary';

describe('shared glossary', () => {
  it('has an entry for every catalog metric', () => {
    for (const m of METRICS_CATALOG) expect(glossaryEntry(m.id), m.id).toBeDefined();
  });

  it.each([
    'field_tilt',
    'directness',
    'ppda',
    'xpts',
    'xgd',
    'finishing',
    'gk_opp_finishing',
    'own_goals',
    'momentum',
    'xt',
    'percentile',
    'per90',
    'small_sample',
    'luck_heavy',
    'rating',
    'position_rating',
    'progressive_pass',
    'progressive_carry',
    'big_chance',
    'possession',
    'key_pass',
  ])('defines %s in plain words', (key) => {
    expect(GLOSSARY[key]?.short.length).toBeGreaterThan(30);
  });

  it('points card titles only at terms that exist', () => {
    for (const term of Object.values(CARD_TERMS)) expect(GLOSSARY[term], term).toBeDefined();
  });

  describe('lookupGlossary', () => {
    it.each([
      ['field tilt', 'field_tilt'],
      ['What does field tilt mean?', 'field_tilt'],
      ['what is PPDA', 'ppda'],
      ['expected goals', 'xg'],
      ['xG difference', 'xgd'],
      ['goalkeeping and opposition finishing', 'gk_opp_finishing'],
      ['per 90', 'per90'],
      ['luck-heavy', 'luck_heavy'],
      ['position rating', 'position_rating'],
      ['centre-back rating', 'position_rating'],
      ['what is the midfield rating?', 'position_rating'],
      ['rating', 'rating'],
      ['match rating', 'rating'],
    ])('finds %s', (text, key) => {
      expect(lookupGlossary(text)?.key).toBe(key);
    });

    it('finds nothing for a term it does not define', () => {
      expect(lookupGlossary('what is a false 9')).toBeUndefined();
      expect(lookupGlossary('   ')).toBeUndefined();
    });
  });
});
