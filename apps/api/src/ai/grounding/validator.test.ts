import { beforeEach, describe, expect, it } from 'vitest';
import { FactRegistry } from './facts';
import { validate, type KnownName, type RuleNumber } from './validator';

const evidence = { cardRef: 'c', field: 'f' };
let reg: FactRegistry;
let num: string;
let player: string;
let cause: string;
let action: string;

const names: KnownName[] = [
  { name: 'Jamie Vardy', kind: 'player', aliases: ['Vards'] },
  { name: 'Leicester City', kind: 'team', aliases: ['the Foxes'] },
  { name: 'Premier League', kind: 'competition' },
  { name: 'Mesut Özil', kind: 'player' },
];

const ph = (id: string): string => `{${id}}`;
const rulesOf = (text: string): RuleNumber[] => [
  ...new Set(
    validate(text, { registry: reg, names, wordRules: true }).violations.map((v) => v.rule),
  ),
];

beforeEach(() => {
  reg = new FactRegistry();
  num = reg.register({ kind: 'number', value: 0.42, display: '0.42', evidence }).id;
  player = reg.register({
    kind: 'player',
    value: 'Jamie Vardy',
    display: 'Jamie Vardy',
    evidence,
  }).id;
  cause = reg.register({
    kind: 'cause',
    value: 'fewer shots',
    display: 'fewer shots',
    evidence,
  }).id;
  action = reg.register({
    kind: 'action',
    value: 'scout wingers',
    display: 'scouting wingers',
    evidence,
  }).id;
});

describe('validator: a clean sentence passes', () => {
  it('accepts prose built from placeholders', () => {
    const res = validate(
      `${ph(player)} averaged ${ph(num)} xG per game, one of the highest in the group.`,
      {
        registry: reg,
        names,
      },
    );
    expect(res.violations).toEqual([]);
    expect(res.ok).toBe(true);
  });
});

describe('rule 1: no digits outside placeholders', () => {
  it('rejects a typed number', () => {
    expect(rulesOf('He scored 23 goals.')).toContain(1);
  });
  it('rejects a typed decimal and percentage', () => {
    expect(rulesOf('A conversion of 18.5% stands out.')).toContain(1);
  });
  it('passes when the only digits live inside placeholders', () => {
    expect(rulesOf(`Scored ${ph(num)} per game.`)).not.toContain(1);
  });
});

describe('rule 2: no number words', () => {
  it.each([
    'He scored twenty goals.',
    'A hundred touches.',
    'Twice as many shots.',
    'Almost half of them.',
    'A dozen chances.',
    'Doubled output.',
  ])('rejects %s', (text) => expect(rulesOf(text)).toContain(2));
  it.each([
    'One of the best finishers.',
    'No one matched him.',
    'They help one another.',
    'Strong in the first half.',
    'A half-time change.',
  ])('allows the idiom in %s', (text) => expect(rulesOf(text)).not.toContain(2));
  it('rejects "one" used as a count', () => {
    expect(rulesOf('He scored one goal.')).toContain(2);
  });
});

describe('rule 3: placeholders must exist in this turn', () => {
  it('rejects an unknown id', () => {
    expect(rulesOf('Scored {f99} per game.')).toContain(3);
  });
  it('rejects a malformed placeholder', () => {
    expect(rulesOf('Scored {12} per game.')).toContain(3);
  });
  it('accepts a known id', () => {
    expect(rulesOf(`Scored ${ph(num)} per game.`)).not.toContain(3);
  });
});

describe('rule 4: no known names outside placeholders', () => {
  it('rejects a typed full name', () => {
    expect(rulesOf('Jamie Vardy leads the group.')).toContain(4);
  });
  it('rejects a typed surname', () => {
    expect(rulesOf('Vardy leads the group.')).toContain(4);
  });
  it('rejects a nickname alias', () => {
    expect(rulesOf('The Foxes dominated.')).toContain(4);
  });
  it('folds accents, so Ozil is caught for Özil', () => {
    expect(rulesOf('Ozil created chances.')).toContain(4);
  });
  it('rejects a competition name', () => {
    expect(rulesOf('Best in the Premier League.')).toContain(4);
  });
  it('does not fire on a word that merely contains a name', () => {
    expect(rulesOf('Vardyesque movement.')).not.toContain(4);
  });
  it('passes when the name is a placeholder', () => {
    expect(rulesOf(`${ph(player)} leads the group.`)).not.toContain(4);
  });
});

describe('rule 5: causal language needs a cause fact', () => {
  it('rejects "because" with no cause fact', () => {
    expect(rulesOf(`Output fell because of the schedule.`)).toContain(5);
  });
  it('rejects a cause cited in a different sentence', () => {
    expect(rulesOf(`Output fell due to the run. See ${ph(cause)}.`)).toContain(5);
  });
  it('rejects a number fact in place of a cause fact', () => {
    expect(rulesOf(`Output fell due to ${ph(num)}.`)).toContain(5);
  });
  it.each(['thanks to', 'driven by', 'as a result of', 'led to', 'caused'])(
    'rejects "%s"',
    (phrase) => {
      expect(rulesOf(`Form dropped, ${phrase} the run.`)).toContain(5);
    },
  );
  it('passes when the same sentence cites a cause fact', () => {
    expect(rulesOf(`Output fell due to ${ph(cause)}.`)).not.toContain(5);
  });
});

describe('rule 6: no betting language', () => {
  it.each([
    'The odds favour him.',
    'A safe bet.',
    'Place a stake.',
    'An accumulator pick.',
    'A tip for the weekend.',
  ])('rejects %s', (text) => expect(rulesOf(text)).toContain(6));
  it('passes ordinary prose', () => {
    expect(rulesOf('Output was steady.')).not.toContain(6);
  });
});

describe('rule 7: no value talk, certainty or unsupported advice', () => {
  it.each([
    'His market value is high.',
    'A wage demand.',
    'Worth a look.',
    'Costs a £ fee.',
    'A bargain.',
  ])('rejects value language in %s', (text) => expect(rulesOf(text)).toContain(7));
  it.each(['He will score again.', 'A guaranteed starter.', 'They must sign him.'])(
    'rejects certainty in %s',
    (text) => expect(rulesOf(text)).toContain(7),
  );
  it('rejects a recommendation with no action fact', () => {
    expect(rulesOf('You should target wingers.')).toContain(7);
  });
  it('allows a recommendation that cites an action fact', () => {
    expect(rulesOf(`You should target wingers, see ${ph(action)}.`)).not.toContain(7);
  });
  it('does not accept a cause fact as an action fact', () => {
    expect(rulesOf(`You should target wingers, see ${ph(cause)}.`)).toContain(7);
  });
});

describe('rule 8: length and sentence caps', () => {
  it('rejects text over the character cap', () => {
    const res = validate(`${'Steady output. '.repeat(30)}`, {
      registry: reg,
      maxChars: 100,
      maxSentences: 99,
    });
    expect(res.violations.map((v) => v.rule)).toContain(8);
  });
  it('rejects more sentences than allowed', () => {
    const res = validate('Good. Better. Best. Done.', { registry: reg, maxSentences: 3 });
    expect(res.violations.map((v) => v.rule)).toContain(8);
  });
  it('rejects empty text', () => {
    expect(validate('   ', { registry: reg }).ok).toBe(false);
  });
  it('passes within both caps', () => {
    expect(
      validate('Steady output. Few risks.', { registry: reg, maxChars: 100, maxSentences: 3 }).ok,
    ).toBe(true);
  });
});

describe('violations', () => {
  it('reports every rule broken, each with a message for the repair prompt', () => {
    const res = validate('Vardy scored 23, odds are good because he is hot.', {
      registry: reg,
      names,
    });
    expect([...new Set(res.violations.map((v) => v.rule))].sort()).toEqual([1, 4, 5, 6]);
    expect(res.violations.every((v) => v.message.length > 0)).toBe(true);
  });
});

describe('rule 9: evaluative words need a fact whose band allows them', () => {
  const evid = { cardRef: 'key_metrics_table', field: 'rows[0].percentile' };
  let good: string;
  let poor: string;
  beforeEach(() => {
    good = reg.register({
      kind: 'number',
      value: 82,
      display: '82',
      evidence: evid,
      band: 'good',
    }).id;
    poor = reg.register({
      kind: 'number',
      value: 4,
      display: '4',
      evidence: { ...evid, field: 'rows[1].percentile' },
      band: 'poor',
    }).id;
  });

  it('accepts a word that fits the cited band', () => {
    expect(rulesOf(`${ph(player)} is strong on ${ph(good)}.`)).toEqual([]);
    expect(rulesOf(`${ph(player)} is weak on ${ph(poor)}.`)).toEqual([]);
  });

  it('rejects a word the band does not allow, naming the band', () => {
    const res = validate(`${ph(player)} is elite on ${ph(good)}.`, {
      registry: reg,
      names,
      wordRules: true,
    });
    expect(res.violations.map((v) => v.rule)).toEqual([9]);
    expect(res.violations[0]?.message).toContain('good');
    expect(rulesOf(`${ph(player)} is strong on ${ph(poor)}.`)).toEqual([9]);
  });

  it('rejects a judgement in a sentence that cites no banded fact', () => {
    expect(rulesOf(`${ph(player)} is strong on ${ph(num)}.`)).toEqual([9]);
  });

  it('reads "below average" as one phrase, not as "average"', () => {
    const below = reg.register({
      kind: 'number',
      value: 20,
      display: '20',
      evidence: evid,
      band: 'below_average',
      metricId: 'x',
    }).id;
    expect(rulesOf(`${ph(player)} is below average on ${ph(below)}.`)).toEqual([]);
    expect(rulesOf(`${ph(player)} is below average on ${ph(good)}.`)).toEqual([9]);
  });
});

describe('rule 10: trend words and comparatives must match the facts', () => {
  const evid = { cardRef: 'form_trend', field: 'kpis[1].value' };
  let down: string;
  let up: string;
  let hi: string;
  let lo: string;
  beforeEach(() => {
    down = reg.register({
      kind: 'number',
      value: 0.6,
      display: '0.6',
      evidence: evid,
      trend: 'declining',
      polarity: 'lower_better',
    }).id;
    up = reg.register({
      kind: 'number',
      value: 0.3,
      display: '0.3',
      evidence: { ...evid, field: 'kpis[2].value' },
      trend: 'improving',
    }).id;
    hi = reg.register({
      kind: 'number',
      value: 3,
      display: '3',
      evidence: { ...evid, field: 'rows[0].per90' },
      polarity: 'lower_better',
    }).id;
    lo = reg.register({
      kind: 'number',
      value: 1,
      display: '1',
      evidence: { ...evid, field: 'rows[1].per90' },
      polarity: 'lower_better',
    }).id;
  });

  it('accepts a trend word that matches the cited trend', () => {
    expect(rulesOf(`Discipline is declining at ${ph(down)}.`)).toEqual([]);
    expect(rulesOf(`Output is improving at ${ph(up)}.`)).toEqual([]);
  });

  it('rejects a trend word that contradicts, or has no trend fact behind it', () => {
    const res = validate(`Discipline is improving at ${ph(down)}.`, {
      registry: reg,
      names,
      wordRules: true,
    });
    expect(res.violations.map((v) => v.rule)).toEqual([10]);
    expect(res.violations[0]?.message).toContain('declining');
    expect(rulesOf(`Output is steady at ${ph(num)}.`)).toEqual([10]);
  });

  it('checks the order of a comparative', () => {
    expect(rulesOf(`${ph(hi)} is higher than ${ph(lo)}.`)).toEqual([]);
    expect(rulesOf(`${ph(hi)} is lower than ${ph(lo)}.`)).toEqual([10]);
    expect(rulesOf(`${ph(lo)} is fewer than ${ph(hi)}.`)).toEqual([]);
  });

  it('reads better and worse through polarity', () => {
    // Lower is better, so the smaller figure is the better one.
    expect(rulesOf(`${ph(lo)} is better than ${ph(hi)}.`)).toEqual([]);
    expect(rulesOf(`${ph(hi)} is better than ${ph(lo)}.`)).toEqual([10]);
    expect(rulesOf(`${ph(hi)} is worse than ${ph(lo)}.`)).toEqual([]);
    // No polarity on either fact: better cannot be checked, so it is refused.
    expect(rulesOf(`${ph(num)} is better than ${ph(up)}.`)).toEqual([10]);
  });
});

describe('word rules are opt-in', () => {
  it('leaves rules 9 and 10 off unless asked, so chat replies are not judged by them', () => {
    const text = `${ph(player)} is strong and improving at ${ph(num)}.`;
    expect(validate(text, { registry: reg, names }).ok).toBe(true);
    expect(
      validate(text, { registry: reg, names, wordRules: true }).violations.map((v) => v.rule),
    ).toEqual([9, 10]);
  });
});

describe('general profile', () => {
  const registry = new FactRegistry();
  const names = [{ name: 'Alex Example', kind: 'player' as const }];
  const general = (text: string) => validate(text, { registry, names, profile: 'general' });

  it('accepts plain football explanation, formation strings and role numbers', () => {
    expect(
      general('A false 9 drops deep, often in a 4-3-3 or a 4-2-3-1, because it creates space.').ok,
    ).toBe(true);
    expect(general('A number 10 plays between the lines, and a back three is common.').ok).toBe(
      true,
    );
  });

  it('refuses stat-like numbers, placeholders and corpus names', () => {
    expect(general('He scores 25 goals a season.').violations.map((v) => v.rule)).toContain(1);
    expect(general('A striker scores 0.4 per game.').ok).toBe(false);
    expect(general('Fact {f1} says so.').violations.map((v) => v.rule)).toContain(3);
    expect(general('Alex Example plays false nine.').violations.map((v) => v.rule)).toContain(4);
  });

  it('keeps the betting, fee and certainty rules', () => {
    expect(general('Place a bet on a false nine.').ok).toBe(false);
    expect(general('A good false nine commands a huge fee.').ok).toBe(false);
    expect(general('A false nine will definitely score.').ok).toBe(false);
  });
});
