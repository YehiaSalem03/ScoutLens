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
  ...new Set(validate(text, { registry: reg, names }).violations.map((v) => v.rule)),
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
