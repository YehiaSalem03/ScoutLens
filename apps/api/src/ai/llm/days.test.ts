import { describe, expect, it } from 'vitest';
import { dayKey, nextDayStart } from './days';

const at = (iso: string) => Date.parse(iso);

describe('quota days', () => {
  it('starts a Gemini day at midnight Pacific and a Groq day at midnight UTC', () => {
    const late = new Date('2026-12-09T07:59:59Z');
    expect(dayKey('gemini', late)).toBe('2026-12-08');
    expect(dayKey('groq', late)).toBe('2026-12-09');
    expect(dayKey('gemini', new Date('2026-12-09T08:00:00Z'))).toBe('2026-12-09');
    expect(nextDayStart('gemini', at('2026-12-08T10:00:00Z'))).toBe(at('2026-12-09T08:00:00Z'));
    expect(nextDayStart('groq', at('2026-12-08T10:00:00Z'))).toBe(at('2026-12-09T00:00:00Z'));
  });

  it('follows the Pacific clock changes', () => {
    // 8 March 2026 is 23 hours long there, 1 November 2026 is 25.
    expect(nextDayStart('gemini', at('2026-03-08T08:00:00Z'))).toBe(at('2026-03-09T07:00:00Z'));
    expect(nextDayStart('gemini', at('2026-11-01T07:00:00Z'))).toBe(at('2026-11-02T08:00:00Z'));
    expect(dayKey('gemini', new Date('2026-06-02T06:59:59Z'))).toBe('2026-06-01');
    expect(dayKey('gemini', new Date('2026-06-02T07:00:00Z'))).toBe('2026-06-02');
  });
});
