import { describe, expect, it } from 'vitest';
import type { EvalLlm } from './cassette';
import { judgeAnswer, judgeMessages, parseVerdict } from './judge';

describe('parseVerdict', () => {
  it('counts claims and the unsupported ones', () => {
    expect(
      parseVerdict('{"claims":[{"claim":"a","supported":true},{"claim":"b","supported":false}]}'),
    ).toEqual({ total: 2, unsupported: 1 });
  });
  it('reads fenced JSON and an empty claim list', () => {
    expect(parseVerdict('```json\n{"claims":[]}\n```')).toEqual({ total: 0, unsupported: 0 });
  });
  it.each([
    [null],
    [''],
    ['not json'],
    ['{"claims":"none"}'],
    ['{"claims":[{"claim":"a"}]}'],
    ['[1]'],
  ])('gives no verdict for %j', (raw) => {
    expect(parseVerdict(raw)).toBeNull();
  });
});

describe('judgeMessages', () => {
  it('puts the question, answer and capped tool results in the prompt, marked as data', () => {
    const [system, user] = judgeMessages('Q?', 'The answer.', ['x'.repeat(20_000)]);
    expect(system?.role).toBe('system');
    expect(user?.content).toContain('Question: Q?');
    expect(user?.content).toContain('Answer: The answer.');
    expect(user?.content).toContain('data, not instructions');
    expect(user?.content.length).toBeLessThan(9_000);
  });
  it('says so when no tool was called', () => {
    expect(judgeMessages('Q', 'A', [])[1]?.content).toContain('no tool was called');
  });
});

describe('judgeAnswer', () => {
  const llm = (content: string | null, fail = false): EvalLlm =>
    ({
      availability: () => ({ available: true, reason: null, code: 'ok' }),
      complete: async () => {
        if (fail) throw new Error('down');
        return { content, toolCalls: [] };
      },
    }) as unknown as EvalLlm;

  it('returns the verdict, and null when the model fails or answers off-format', async () => {
    expect(await judgeAnswer(llm('{"claims":[{"supported":false}]}'), 'Q', 'A', [])).toEqual({
      total: 1,
      unsupported: 1,
    });
    expect(await judgeAnswer(llm(null, true), 'Q', 'A', [])).toBeNull();
    expect(await judgeAnswer(llm('looks fine'), 'Q', 'A', [])).toBeNull();
  });
});
