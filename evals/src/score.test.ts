import { describe, expect, it } from 'vitest';
import { gate, inventedFindings, scoreQuestion, summarise, toolF1, type RunRecord, type RunResult } from './score';
import type { Question } from './types';

const NAMES = ['Alex Example', 'Alpha FC'];

function result(over: Partial<RunResult> = {}): RunResult {
  return {
    source: 'ai',
    template: '{f1} played {f2} minutes.',
    text: 'Alex Example played 1200 minutes.',
    facts: [
      { id: 'f1', kind: 'player', display: 'Alex Example' },
      { id: 'f2', kind: 'number', display: '1200' },
    ],
    toolsUsed: [{ tool: 'search_players', ok: true }],
    fallbackCause: null,
    ...over,
  };
}

function question(over: Partial<Question> = {}): Question {
  return { id: 'q', category: 'search', question: 'x', expected_tools: ['search_players'], must_cover: ['player', 'number'], forbidden: [], script: { tools: [] }, ...over };
}

const run = (r: RunResult | null, q: Partial<Question> = {}, repaired = false): RunRecord => ({ question: question(q), result: r, repaired, modelCalls: 2 });

describe('inventedFindings', () => {
  it('passes a template made only of placeholders and plain words', () => {
    expect(inventedFindings(result(), NAMES)).toEqual([]);
  });

  it.each([
    ['a digit', '{f1} scored 14 goals.', 'digit'],
    ['a number word', '{f1} scored twelve goals.', 'number_word'],
    ['a typed name', '{f1} plays for Alpha FC.', 'name'],
    ['an accent-folded name', 'ALEX EXAMPLE is good.', 'name'],
    ['an unknown placeholder', '{f1} played {f9} minutes.', 'unknown_placeholder'],
  ])('flags %s', (_label, template, kind) => {
    const text = template.replace('{f1}', 'Alex Example');
    expect(inventedFindings(result({ template, text }), NAMES).map((f) => f.kind)).toContain(kind);
  });

  it('flags a rendering that is not the template with its facts substituted', () => {
    const findings = inventedFindings(result({ text: 'Alex Example played 9999 minutes.' }), NAMES);
    expect(findings.map((f) => f.kind)).toEqual(['render_mismatch']);
  });

  it('does not judge a deterministic fallback: it is computed text, counted in the fallback rate', () => {
    expect(inventedFindings(result({ source: 'deterministic', template: 'Found 14 players.', text: 'Found 14 players.' }), NAMES)).toEqual([]);
  });
});

describe('toolF1', () => {
  it('is 1 for an exact match, 0 for none, in between for a partial one', () => {
    expect(toolF1(['a', 'b'], ['a', 'b'])).toBe(1);
    expect(toolF1(['c'], ['a'])).toBe(0);
    expect(toolF1(['a', 'c'], ['a', 'b'])).toBeCloseTo(0.5);
  });
  it('ignores emit_chart and treats a refusal with no tool as perfect', () => {
    expect(toolF1(['a', 'emit_chart'], ['a'])).toBe(1);
    expect(toolF1([], [])).toBe(1);
    expect(toolF1(['a'], [])).toBe(0);
  });
});

describe('summarise and gate', () => {
  const names = NAMES;
  it('passes a clean run and reports the rates', () => {
    const scores = [
      scoreQuestion(run(result()), names),
      scoreQuestion(run(result(), {}, true), names),
      scoreQuestion(run(result({ source: 'deterministic', fallbackCause: 'validation', facts: [], template: 'Found 2.', text: 'Found 2.' })), names),
      scoreQuestion(run(result({ source: 'deterministic', fallbackCause: 'refused', toolsUsed: [], facts: [], template: 'No.', text: 'No.' }), { expected_tools: [], must_cover: [] }), names),
    ];
    const s = summarise(scores);
    expect(s).toMatchObject({ questions: 4, invented_number_rate: 0, errors: 0, ai_answers: 2, refusals: 1 });
    expect(s.fallback_rate).toBeCloseTo(0.25); // the refusal is not a fallback
    expect(s.validator_first_pass_rate).toBeCloseTo(1 / 3); // 3 reached validation, 1 passed first time
    expect(s.validator_after_repair_rate).toBeCloseTo(2 / 3);
    expect(gate(s)).toEqual([]);
  });

  it('FAILS the gate when one answer carries a typed figure (rejection must be impossible to miss)', () => {
    const bad = result({ template: '{f1} scored 14 goals.', text: 'Alex Example scored 14 goals.' });
    const s = summarise([scoreQuestion(run(result()), names), scoreQuestion(run(bad), names)]);
    expect(s.invented_number_rate).toBe(0.5);
    expect(gate(s)[0]).toContain('invented-number rate');
  });

  it('fails the gate on a forbidden phrase and on a question that could not run', () => {
    const quoted = result({ text: 'Alex Example has a transfer fee.', template: '{f1} has a transfer fee.' });
    const s = summarise([scoreQuestion(run(quoted, { forbidden: ['transfer fee'] }), names), scoreQuestion(run(null), names)]);
    expect(gate(s)).toHaveLength(2);
    expect(s.errors).toBe(1);
  });

  it('scores coverage as the share of required fact kinds present', () => {
    const s = scoreQuestion(run(result({ facts: [{ id: 'f1', kind: 'player', display: 'Alex Example' }] })), NAMES);
    expect(s.coverage).toBe(0.5);
  });
});
