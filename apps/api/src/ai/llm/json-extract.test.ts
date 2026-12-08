import { describe, expect, it } from 'vitest';
import { extractJson } from './json-extract';

describe('extractJson', () => {
  it('parses plain JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
  });

  it('strips a ```json fence', () => {
    expect(extractJson('```json\n{"a": [1, 2]}\n```')).toEqual({ ok: true, value: { a: [1, 2] } });
  });

  it('finds the outermost object inside prose', () => {
    const r = extractJson('Sure! Here you go: {"a":{"b":"}"}} hope that helps');
    expect(r).toEqual({ ok: true, value: { a: { b: '}' } } });
  });

  it('prefers an array that starts before an object', () => {
    expect(extractJson('result: [{"a":1},{"a":2}] done')).toEqual({
      ok: true,
      value: [{ a: 1 }, { a: 2 }],
    });
  });

  it('reports failure instead of throwing', () => {
    expect(extractJson('no json here').ok).toBe(false);
    expect(extractJson('').ok).toBe(false);
    expect(extractJson('{"a":').ok).toBe(false);
  });
});
