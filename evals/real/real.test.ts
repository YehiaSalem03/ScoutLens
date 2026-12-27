import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHECKS, type Check } from './checks';
import { runQuestions, turnKey, type Asked, type Message, type Question } from './runner';
import { score, summarise, type Answer } from './score';

const questions = JSON.parse(
  readFileSync(new URL('./questions.json', import.meta.url), 'utf8'),
) as Question[];

const asked = (text: string, extra: Partial<Asked> = {}): Asked => ({
  ms: 1_000,
  source: 'ai',
  cause: null,
  model: 'gemini-helium',
  text,
  blocks: ['verdict', 'point'],
  calls: 2,
  strongCalls: 1,
  ...extra,
});
const answer = (text: string, extra: Partial<Asked> = {}): Answer => ({
  id: 'S1',
  turn: 0,
  question: 'Who?',
  ...asked(text, extra),
});

describe('the questions', () => {
  it('are 50, each with something to check', () => {
    const keys = questions.flatMap((q) =>
      q.turns.map((_, turn) => (turn === 0 ? q.id : turnKey(q.id, turn))),
    );
    expect(keys).toHaveLength(50);
    expect(keys.filter((k) => !CHECKS[k])).toEqual([]);
    expect(Object.keys(CHECKS).filter((k) => !keys.includes(k))).toEqual([]);
  });
});

describe('score', () => {
  const check: Check = {
    names: { sql: 'n', min: 2, kind: 'player' },
    words: ['goal'],
    weakness: 'w',
  };
  const rows = {
    n: [
      { name: 'Invented Áccent', nickname: null },
      { name: 'Second Full Name', nickname: 'Nickname Surname' },
    ],
    w: [{ '1': 1 }],
  };

  it('finds names by surname or nickname, without accents', () => {
    const s = score(answer('**Accent and Surname lead for goals.**\n- Watch: thin.'), check, rows);
    expect(s).toMatchObject({ answered: true, correct: true, position: true, weakness: true });
  });

  it('says what is missing, and a fallback is not correct', () => {
    expect(score(answer('It depends on who you ask about goals.'), check, rows)).toMatchObject({
      correct: false,
      position: false,
      weakness: false,
      missed: ['names 0/2'],
    });
    const canned = score(
      answer('Player and Surname scored goals.', { source: 'deterministic' }),
      check,
      rows,
    );
    expect(canned).toMatchObject({ answered: false, correct: false });
    expect(score(answer('x'), { weakness: 'none' }, rows).weakness).toBeNull();
  });

  it('reads teams, formations, scores, directions and ages', () => {
    const one = (kind: 'team' | 'formation' | 'text', value: string, text: string) =>
      score(answer(text), { names: { sql: 'q', min: 1, kind } }, { q: [{ value }] }).correct;
    expect(one('team', 'Invented City', 'Invented were strong.')).toBe(true);
    expect(one('team', 'Manchester Invented', 'Manchester were strong.')).toBe(false);
    expect(one('formation', '442', 'They line up 4-4-2.')).toBe(true);
    expect(one('text', '2-1', 'It finished 2\u20131.')).toBe(true);
    const direction = { sql: 'd', words: { over: ['more than'] } };
    const keyed = { d: [{ key: 'over' }] };
    expect(score(answer('They scored more than expected.'), { direction }, keyed).correct).toBe(
      true,
    );
    expect(score(answer('He is 23.'), { age: true }, {}).correct).toBe(true);
    expect(score(answer('He ranks 23rd with 31%.'), { age: true }, {}).correct).toBe(false);
  });

  it('sums up a run', () => {
    const scored = [
      { answer: answer('Accent, Surname: goals.'), score: score(answer('x'), {}, {}) },
    ];
    expect(summarise(scored, 44)).toContain('| Questions done | 1 of 44 |');
  });
});

describe('runQuestions', () => {
  const few: Question[] = [
    { id: 'A', persona: 'scouting', context: { view: 'home' }, turns: ['one', 'two'] },
    { id: 'B', persona: 'match', context: { view: 'home' }, turns: ['three'] },
  ];
  async function run(
    extra: Partial<Parameters<typeof runQuestions>[0]> = {},
    reply: (q: string) => Asked = (q) => asked(`re ${q}`),
  ) {
    const kept: Answer[] = [];
    const seen: Message[][] = [];
    const result = await runQuestions({
      questions: few,
      done: [],
      parallel: 2,
      ask: async (_, messages) => {
        seen.push([...messages]);
        return reply(messages.at(-1)?.content ?? '');
      },
      keep: (a) => kept.push(a),
      ...extra,
    });
    return { ...result, kept, seen };
  }

  it('asks each turn with the earlier ones as history', async () => {
    const { kept, seen } = await run({ parallel: 1 });
    expect(kept.map((a) => turnKey(a.id, a.turn))).toEqual(['A.0', 'A.1', 'B.0']);
    expect(seen[1]?.map((m) => m.content)).toEqual(['one', 're one', 'two']);
  });

  it('asks only what is missing, unless an id is named', async () => {
    const first = (await run()).kept;
    const done = first.filter((a) => a.id === 'A' && a.turn === 0);
    const resumed = await run({ done, parallel: 1 });
    expect(resumed.kept.map((a) => turnKey(a.id, a.turn))).toEqual(['A.1', 'B.0']);
    expect(resumed.seen[0]?.[1]?.content).toBe('re one');
    expect((await run({ done: first })).asked).toBe(0);
    expect((await run({ done: first, only: new Set(['B']) })).asked).toBe(1);
  });

  it('leaves a question the models never got for another run', async () => {
    const down = await run({}, (q) =>
      asked('', { source: 'deterministic', cause: q === 'one' ? 'unavailable' : 'grounding' }),
    );
    expect(down.kept.map((a) => a.id)).toEqual(['B']);
  });

  it('stops at its limit or when told to', async () => {
    expect((await run({ limit: 2 })).asked).toBe(2);
    expect(await run({ stop: () => 'spent' })).toMatchObject({ asked: 0, stopped: 'spent' });
  });
});
