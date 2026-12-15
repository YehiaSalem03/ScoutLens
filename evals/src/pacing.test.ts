import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { Pacer, selectQuestions } from './pacing';
import { questionSchema, type Question } from './types';

const q = (id: string, category: Question['category'], tags?: string[]): Question =>
  questionSchema.parse({
    id,
    category,
    question: 'x',
    expected_tools: [],
    must_cover: [],
    forbidden: [],
    script: { tools: [] },
    ...(tags ? { tags } : {}),
  });

const all = [
  q('search-01', 'search', ['h2h']),
  q('search-02', 'search'),
  q('team-01', 'team', ['h2h']),
];

describe('selectQuestions', () => {
  it('keeps everything without --only', () => {
    expect(selectQuestions(all, undefined)).toHaveLength(3);
    expect(selectQuestions(all, '')).toHaveLength(3);
  });

  it('matches ids, categories and tags, in file order', () => {
    expect(selectQuestions(all, 'h2h').map((x) => x.id)).toEqual(['search-01', 'team-01']);
    expect(selectQuestions(all, 'search').map((x) => x.id)).toEqual(['search-01', 'search-02']);
    expect(selectQuestions(all, 'team-01, search-02').map((x) => x.id)).toEqual([
      'search-02',
      'team-01',
    ]);
  });

  it('fails on a token that matches nothing', () => {
    expect(() => selectQuestions(all, 'search,nope')).toThrow(/nope/);
  });
});

describe('Pacer', () => {
  function clock() {
    let t = 1_000_000;
    const slept: number[] = [];
    return {
      now: () => t,
      sleep: async (ms: number) => {
        slept.push(ms);
        t += ms;
      },
      slept,
      advance: (ms: number) => {
        t += ms;
      },
    };
  }

  it('is inactive with no limits and never waits', async () => {
    const c = clock();
    const p = new Pacer({ now: c.now, sleep: c.sleep });
    expect(p.active).toBe(false);
    await p.beforeCall();
    await p.beforeCall();
    expect(c.slept).toEqual([]);
  });

  it('spaces call starts 60/rpm seconds apart', async () => {
    const c = clock();
    const p = new Pacer({ rpm: 10, now: c.now, sleep: c.sleep });
    await p.beforeCall();
    c.advance(2000);
    await p.beforeCall();
    expect(c.slept).toEqual([4000]);
  });

  it('waits until the trailing minute leaves room for a call as big as the last', async () => {
    const c = clock();
    const p = new Pacer({ tpm: 8000, now: c.now, sleep: c.sleep });
    await p.beforeCall();
    p.afterCall({ inputTokens: 3500, outputTokens: 500 });
    c.advance(10_000);
    await p.beforeCall(); // 4000 used + 4000 next fits exactly
    p.afterCall({ inputTokens: 3500, outputTokens: 500 });
    expect(c.slept).toEqual([]);
    c.advance(10_000);
    await p.beforeCall(); // 8000 used: the first entry must age out, 40s from now
    expect(c.slept).toEqual([40_000]);
  });

  it('does not wait for a window that has already passed', async () => {
    const c = clock();
    const p = new Pacer({ tpm: 5000, now: c.now, sleep: c.sleep });
    await p.beforeCall();
    p.afterCall({ inputTokens: 4000, outputTokens: 500 });
    c.advance(61_000);
    await p.beforeCall();
    expect(c.slept).toEqual([]);
  });
});

describe('the h2h set', () => {
  it('is the fixed 20 questions with the planned spread', () => {
    const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'questions.yaml');
    const all = (parse(readFileSync(file, 'utf8')) as unknown[]).map((x) =>
      questionSchema.parse(x),
    );
    const h2h = selectQuestions(all, 'h2h');
    const count: Record<string, number> = {};
    for (const x of h2h) count[x.category] = (count[x.category] ?? 0) + 1;
    expect(h2h).toHaveLength(20);
    expect(count).toEqual({
      search: 3,
      profile: 3,
      compare: 3,
      similar: 2,
      team: 3,
      whatif: 2,
      multistep: 2,
      adversarial: 2,
    });
  });
});
