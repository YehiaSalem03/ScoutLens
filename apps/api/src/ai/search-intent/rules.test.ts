import { TUNABLES } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { matchRules } from './rules';

const YOUNG = TUNABLES.ai.searchIntentYoungAgeMax.value;

describe('matchRules', () => {
  const table: Array<{
    text: string;
    pos?: string | null;
    archetype?: string | null;
    ageMin?: number | null;
    ageMax?: number | null;
    minMinutes?: number | null;
    unsupported?: string[];
  }> = [
    { text: 'ball-playing centre-back', pos: 'CB', archetype: 'ball-playing-centre-back' },
    { text: 'Find me a poacher', pos: 'ST', archetype: 'poacher' },
    { text: 'press resistant midfielder', pos: 'DM_CM', archetype: 'press-resistant-midfielder' },
    { text: 'a ball winner', pos: 'DM_CM', archetype: 'ball-winning-midfielder' },
    { text: 'creative full-back under 24', pos: 'FB', archetype: 'creative-full-back', ageMax: 23 },
    { text: 'strikers', pos: 'ST', archetype: null },
    { text: 'goalkeepers', pos: 'GK' },
    { text: 'wingers over 30', pos: 'AM_W', ageMin: 31 },
    { text: 'midfielders at least 1500 minutes', pos: 'DM_CM', minMinutes: 1500 },
    { text: 'defensive midfielder with over 900 minutes', pos: 'DM_CM', minMinutes: 900 },
    { text: 'striker aged 19 to 23', pos: 'ST', ageMin: 19, ageMax: 23 },
    { text: 'winger between twenty and twenty-four', pos: 'AM_W', ageMin: 20, ageMax: 24 },
    { text: 'young striker', pos: 'ST', ageMax: YOUNG },
    { text: 'young striker under 21', pos: 'ST', ageMax: 20 },
    { text: 'left-footed centre-back', pos: 'CB', unsupported: ['left footed'] },
    { text: 'striker good in the air', pos: 'ST', unsupported: ['good in the air'] },
    {
      text: 'striker under 900 minutes',
      pos: 'ST',
      minMinutes: null,
      unsupported: ['under 900 minutes'],
    },
    { text: 'aerial stoppers', pos: 'CB', archetype: 'aerial-stopper' },
    { text: 'aerially dominant centre-back', pos: 'CB', archetype: 'aerial-stopper' },
    { text: 'defend-first full-back', pos: 'FB', archetype: 'defend-first-full-back' },
    { text: 'defensive fullback', pos: 'FB', archetype: 'defend-first-full-back' },
    { text: 'deep playmaker', pos: 'DM_CM', archetype: 'deep-playmaker' },
    { text: 'deep-lying playmaker', pos: 'DM_CM', archetype: 'deep-playmaker' },
    { text: 'creative midfielder', pos: 'DM_CM', archetype: 'chance-creating-midfielder' },
    { text: 'chance-creating midfielder', pos: 'DM_CM', archetype: 'chance-creating-midfielder' },
    { text: 'creative winger', pos: 'AM_W', archetype: 'chance-creating-attacker' },
    { text: 'creative attacking midfielder', pos: 'AM_W', archetype: 'chance-creating-attacker' },
    { text: 'goal-scoring winger', pos: 'AM_W', archetype: 'goal-scoring-attacker' },
    { text: 'inside forward', pos: 'AM_W', archetype: 'goal-scoring-attacker' },
    { text: 'creative striker', pos: 'ST', archetype: 'creative-striker' },
    { text: 'false nine', pos: 'ST', archetype: 'creative-striker' },
    { text: 'creative full back', pos: 'FB', archetype: 'creative-full-back' },
    { text: 'defensive midfielder', pos: 'DM_CM', archetype: null },
  ];

  it.each(table)('reads "$text"', (row) => {
    const r = matchRules(row.text);
    if (row.pos !== undefined) expect(r.filters.pos).toBe(row.pos);
    if (row.archetype !== undefined) expect(r.filters.archetype).toBe(row.archetype);
    if (row.ageMin !== undefined) expect(r.filters.ageMin).toBe(row.ageMin);
    if (row.ageMax !== undefined) expect(r.filters.ageMax).toBe(row.ageMax);
    if (row.minMinutes !== undefined && row.minMinutes !== null)
      expect(r.filters.minMinutes).toBe(row.minMinutes);
    if (row.minMinutes === null) expect(r.filters.minMinutes).toBeNull();
    expect(r.unsupported).toEqual(row.unsupported ?? []);
  });

  it('fills a preset with its own weights, floors and minutes', () => {
    const r = matchRules('poacher');
    expect(r.filters.weights.map((w) => w.metric_id)).toContain('np_goals');
    expect(r.filters.min.length).toBeGreaterThan(0);
    expect(r.filters.minMinutes).toBe(900);
    expect(r.notes.join(' ')).toMatch(/poacher type/);
  });

  it('explains how it read "young"', () => {
    expect(matchRules('young winger').notes.join(' ')).toContain(`${YOUNG} or under`);
  });

  it('never invents an age that is not in the text', () => {
    const r = matchRules('experienced striker');
    expect(r.filters.ageMin).toBeNull();
    expect(r.filters.ageMax).toBeNull();
    expect(r.unsupported).toEqual(['experienced']);
  });

  it('uses the first position when two are named', () => {
    const r = matchRules('winger or striker');
    expect(r.filters.pos).toBe('AM_W');
    expect(r.notes.join(' ')).toMatch(/one position at a time/);
  });
});
