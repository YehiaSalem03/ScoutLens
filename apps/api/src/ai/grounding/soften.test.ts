import { describe, expect, it } from 'vitest';
import { withoutAdjective } from './soften';

describe('withoutAdjective', () => {
  it('takes the word out and mends the article', () => {
    expect(withoutAdjective('They have a strong overall impact.', 'strong')).toBe(
      'They have an overall impact.',
    );
    expect(withoutAdjective('Keep the ball from their elite creators.', 'elite')).toBe(
      'Keep the ball from their creators.',
    );
  });

  it('leaves a sentence that hangs on the word', () => {
    for (const line of [
      'His passing is weak in midfield.',
      'He is strong and quick.',
      'Strong in the air.',
    ])
      expect(withoutAdjective(line, line.includes('weak') ? 'weak' : 'strong')).toBe(line);
    for (const line of ['Testford had a poor season.', 'They had a poor run of games.'])
      expect(withoutAdjective(line, 'poor')).toBe(line);
    expect(withoutAdjective('They struggled badly.', 'struggled')).toBe('They struggled badly.');
  });
});
