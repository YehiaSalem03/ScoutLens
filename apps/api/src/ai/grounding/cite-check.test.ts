import { describe, expect, it } from 'vitest';
import type { ToolEntity } from '../agent/agent-state';
import { figure } from '../agent/data/figures';
import { checkAnswer, parseAnswer } from './cite-check';
import { annotate } from './cites';
import { FactRegistry } from './facts';
import type { KnownName } from './validator';

const registry = new FactRegistry();
// f1..f10, in this order. Every player and figure here is made up.
annotate(
  {
    data: {
      goals: figure(0.512, 'Alan Testman goals per 90', 'per 90', { percentile: 91 }),
      passing: figure(62.74, 'Alan Testman pass completion', '%', { percentile: 12 }),
      xa: figure(0.12, 'Boris Sample xA per 90', 'per 90', { percentile: 65 }),
      finishing: figure(-3.6, 'Testford goals from their own finishing', 'goals', {
        driver: true,
      }),
      keeping: figure(13.84, 'Testford goals from keeping', 'goals', { driver: true }),
      minutes: figure(3378, 'Alan Testman minutes', 'minutes'),
      over: figure(1.2, 'Alan Testman goals minus xG', 'goals against xG'),
    },
  },
  registry,
);

const entities: ToolEntity[] = [
  { kind: 'player', id: 1, name: 'Alan Testman' },
  { kind: 'player', id: 2, name: 'Boris Sample' },
  { kind: 'team', id: 9, name: 'Testford' },
];
const names: KnownName[] = [
  { name: 'Alan Testman', kind: 'player' },
  { name: 'Boris Sample', kind: 'player' },
  { name: 'Carl Otherman', kind: 'player' },
  { name: 'Ashley Young', kind: 'player' },
  { name: 'Testford', kind: 'team' },
  { name: 'Rival Town', kind: 'team' },
];

const check = (answer: string, question = 'How is Testman playing?') =>
  checkAnswer(answer, registry, entities, names, question);
const codes = (bullet: string, question?: string) =>
  check(`**Alan Testman is the pick.**\n- ${bullet}`, question).map((p) => p.code);

describe('parseAnswer', () => {
  it('reads the verdict, points, cautions and the follow-up', () => {
    const blocks = parseAnswer(
      '**A verdict.**\n\n- A point\n  that wraps.\n- **Watch:** care.\nAgainst: more.\nNext: Who else?\nA last line.',
    );
    expect(blocks.map((b) => [b.type, b.text])).toEqual([
      ['verdict', 'A verdict.'],
      ['point', 'A point that wraps.'],
      ['caution', 'Watch: care.'],
      ['caution', 'Against: more.'],
      ['next', 'Who else?'],
      ['para', 'A last line.'],
    ]);
  });
});

describe('parseAnswer on a light model', () => {
  it('reads an unlabelled closing question as the follow-up, and drops a stray tool call', () => {
    const blocks = parseAnswer(
      'get_card(id=7)\n**A verdict.**\n- Watch: Against: care.\nWho plays like Testman?',
    );
    expect(blocks.map((b) => [b.type, b.text])).toEqual([
      ['verdict', 'A verdict.'],
      ['caution', 'Against: care.'],
      ['next', 'Who plays like Testman?'],
    ]);
  });
});

describe('checkAnswer', () => {
  it('passes an answer whose figures, words and names all hold up', () => {
    expect(
      check(
        '**Alan Testman is an elite goal threat who is weak on the ball.**\n' +
          '- He scores 0.51 [f1] per 90, the 91st percentile [f2], across 3378 [f9] minutes.\n' +
          '- Watch: his passing is weak at 62.74% [f3] (12th percentile [f4]).\n' +
          'Next: How does Testman compare with Boris Sample?',
      ),
    ).toEqual([]);
  });

  it('refuses a wrong value on a real citation', () => {
    const [problem] = check('**Testman scores.**\n- He scores 0.73 [f1] per 90.');
    expect(problem).toMatchObject({ block: 1, code: 'number', excerpt: '0.73' });
    expect(problem?.message).toContain('[f1] is 0.51');
  });

  it('refuses a figure that is right somewhere else on the line', () => {
    expect(codes('He scores 0.12 [f1] per 90 and creates 0.51 [f5] per 90.')).toEqual([
      'number',
      'number',
    ]);
  });

  it('refuses a figure with no citation', () => {
    expect(codes('He scores 0.51 per 90 across 3378 [f9] minutes.')).toEqual(['number']);
    expect(codes('He scores 0.51 [f1] per 90 from 38 matches.')).toEqual(['number']);
  });

  it('refuses a citation that does not exist or is not written as one', () => {
    expect(codes('He scores 0.51 [f99] per 90.')).toEqual(['citation', 'number']);
    expect(codes('He scores often (f1).')).toEqual(['citation']);
  });

  it('accepts citations written together, after the words', () => {
    expect(codes('He scores 0.51 goals per 90, 91st percentile [f1, f2].')).toEqual([]);
  });

  it('refuses a false "elite"', () => {
    expect(codes('His passing is elite at 62.74% [f3].')).toEqual(['judgement']);
    expect(check('**Testman is elite.**\n- His passing sits at 62.74% [f3].')[0]).toMatchObject({
      block: 0,
      code: 'judgement',
    });
  });

  it('wants the label in the same bullet', () => {
    expect(codes('He is an elite finisher.')).toEqual(['judgement']);
    expect(codes('He is strong rather than elite on the ball, at 0.12 [f5] per 90.')).toEqual([
      'judgement',
    ]);
  });

  it('refuses a sign the wrong way round', () => {
    expect(codes('Their own finishing added 3.6 [f7] goals.')).toEqual(['sign']);
    expect(codes('Their own finishing was worth +3.6 [f7] goals.')).toEqual(['sign']);
    expect(codes('Keeping cost them 13.8 [f8] goals.')).toEqual(['sign']);
    expect(codes('He finished 1.2 [f10] goals behind his xG.')).toEqual(['sign']);
  });

  it('accepts a signed figure read the right way', () => {
    expect(
      codes(
        'Their own finishing cost them 3.6 [f7] goals, but keeping added 13.8 [f8] in their favour.',
      ),
    ).toEqual([]);
    expect(codes('Their own finishing was -3.6 [f7] goals.')).toEqual([]);
  });

  it('wants a driver beside causal words', () => {
    expect(codes('He scores because he gets into the box.')).toEqual(['causal']);
    expect(codes('They rose because keeping added 13.8 [f8] goals.')).toEqual([]);
  });

  it('allows numbers that are not figures', () => {
    expect(
      codes(
        'In 2015/16 a 4-2-3-1 put him in the top 5 of 20, per 90, on 14 February 2016 as a false 9.',
      ),
    ).toEqual([]);
    expect(codes('He is the best under-25 option.', 'Find a striker under 25')).toEqual([]);
    expect(codes('He is the best under-23 option.', 'Find a striker under 25')).toEqual(['number']);
    expect(codes('He has 25 goals.', 'Find a striker under 25')).toEqual(['number']);
  });

  it('refuses a player or team the tools did not return', () => {
    expect(codes('Carl Otherman is close behind.')).toEqual(['name']);
    expect(codes('Only Otherman is close.')).toEqual(['name']);
    expect(codes('He scored against Rival Town.')).toEqual(['name']);
    expect(codes('Ashley Young is close behind.')).toEqual(['name']);
  });

  it('allows a name from the question and ordinary words that are also surnames', () => {
    expect(codes('Otherman is close.', 'Is otherman better?')).toEqual([]);
    expect(codes('Few young strikers get this much field tilt.')).toEqual([]);
  });

  it('refuses money and certainty talk', () => {
    expect(codes('He is worth a big fee.')).toEqual(['banned']);
    expect(codes('He will definitely score more.')).toEqual(['banned']);
  });

  it('refuses an empty answer and one with no verdict', () => {
    expect(check('  ')).toMatchObject([{ block: null, code: 'empty' }]);
    expect(check('- A point.')).toMatchObject([{ block: null, code: 'format' }]);
  });

  it('refuses a figure given to someone else', () => {
    expect(codes('Sample scores 0.51 [f1] goals per 90.')).toEqual(['subject']);
    expect(codes('Testman tops Sample’s 0.51 [f1] goals per 90.')).toEqual(['subject']);
    expect(codes('Testman has 0.12 [f5] xA and Sample 0.51 [f1] goals.')).toContain('subject');
  });

  it('lets a comparison name the other player', () => {
    expect(codes('Unlike Sample, he scores 0.51 [f1] per 90.')).toEqual([]);
    expect(codes('Scores 0.51 [f1] per 90, more than Sample.')).toEqual([]);
    expect(codes('Testman scores 0.51 [f1] per 90; Sample has 0.12 [f5] xA.')).toEqual([]);
  });

  it('refuses a figure called something it does not measure', () => {
    expect(codes('He makes 0.51 [f1] assists per 90.')).toEqual(['measure']);
    expect(codes('He finishes 91% [f2] of his chances.')).toEqual(['measure']);
    expect(codes('He is in the 0.51 [f1] percentile.')).toEqual(['measure']);
    expect(codes('He has 0.51 [f1] non-penalty goals per 90.')).toEqual([]);
  });

  it('refuses figures spelled out, not ordinary small numbers', () => {
    expect(codes('He scored twenty-nine goals.')).toEqual(['number']);
    expect(codes('He scored four goals late on.')).toEqual(['number']);
    expect(codes('He is one of two strikers who start, in a league of twenty teams.')).toEqual([]);
  });

  it('wants a cited first place beside "best in the league"', () => {
    expect(codes('He has the highest scoring rate in the league.')).toEqual(['superlative']);
    expect(codes('He has one of the highest scoring rates in the league.')).toEqual([]);
    const own = new FactRegistry();
    annotate({ data: { rank: figure(1, 'Testford directness, league rank of 20', 'rank') } }, own);
    const answer =
      '**Testford are direct.**\n- They play the most direct football in the league (1st [f1]).';
    expect(checkAnswer(answer, own, entities, names, '')).toEqual([]);
  });

  it('reads match ranges and "after" clauses as they are meant', () => {
    expect(
      codes('Matches 11-15, 21-25 and 31-35 were the best runs of a 38-match season.'),
    ).toEqual([]);
    expect(codes('He scored 0.51 [f1] per 90 over 3378 [f9] minutes.')).toEqual([]);
  });

  it('refuses field names in the prose', () => {
    expect(codes('He has 0.51 [f1] np_goals per 90.')).toContain('format');
  });
});

describe('good figures, places and scores', () => {
  const reg = new FactRegistry();
  annotate(
    {
      data: {
        lost: figure(1.31, 'Alan Testman dispossessed per 90', 'per 90', {
          percentile: 85,
          lower: true,
        }),
        place: figure(1, 'Alan Testman place on goals, place of 9', 'place'),
        us: figure(3, 'Testford goals for', 'goals'),
        them: figure(0, 'Testford goals against', 'goals'),
        few: figure(1043, 'Boris Sample minutes', 'minutes'),
        high: figure(0.69, 'Boris Sample goals per 90', 'per 90', { percentile: 96 }),
      },
    },
    reg,
  );
  const found = (line: string) =>
    checkAnswer(`**A verdict.**\n${line}`, reg, entities, [], '').map((p) => p.code);

  it('refuses a caution that calls a good figure a fault', () => {
    expect(
      found(
        '- Watch: Alan Testman loses the ball often, dispossessed 1.31 [f1] per 90 (85th percentile [f2]).',
      ),
    ).toEqual(['measure']);
  });

  it('allows a caution that sets a doubt beside a good figure', () => {
    expect(
      found(
        '- Watch: Boris Sample has 0.69 [f7] goals per 90, strong form in a limited 1043 [f6] minutes.',
      ).filter((c) => c === 'measure'),
    ).toEqual([]);
  });

  it('refuses a place in a filtered list told as one in the league', () => {
    expect(found('- Alan Testman is 1st [f3] in the league.')).toContain('superlative');
    expect(found('- Alan Testman is 1st [f3] of the players found.')).toEqual([]);
  });

  it('reads a score with a citation on each side', () => {
    expect(found('- Testford won 3 [f4]-0 [f5].')).toEqual([]);
    expect(found('- Testford won 3 [f4]-1 [f5].')).toEqual(['number']);
  });
});

describe('a span of matches', () => {
  const form = new FactRegistry();
  annotate({ data: { v: figure(1.06, 'Alan Testman xG per 90, last 5 matches', 'per 90') } }, form);
  const read = (line: string) =>
    checkAnswer(`**Alan Testman is in form.**\n- ${line}`, form, entities, names, '').map(
      (p) => p.code,
    );

  it('needs no citation of its own when the cited figure covers it', () => {
    expect(read('Alan Testman has 1.06 [f1] xG per 90 over the last 5 matches.')).toEqual([]);
  });

  it('is refused when the cited figure covers another', () => {
    expect(read('Alan Testman has 1.06 [f1] xG per 90 over the last 9 matches.')).toContain(
      'number',
    );
    expect(read('Alan Testman scored in 5 matches, with 1.06 [f1] xG per 90.')).toContain('number');
  });
});
