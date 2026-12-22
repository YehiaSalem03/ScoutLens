import { describe, expect, it } from 'vitest';
import { openDuck, rows } from './duck.ts';

describe('openDuck', () => {
  it('caps the workers when asked, and leaves the default alone otherwise', async () => {
    const setting = async (threads?: number): Promise<string | undefined> => {
      const duck = await openDuck(':memory:', false, threads);
      try {
        const [row] = await rows<{ v: string }>(
          duck.conn,
          "SELECT current_setting('threads')::VARCHAR AS v",
        );
        return row?.v;
      } finally {
        duck.close();
      }
    };
    expect(await setting(1)).toBe('1');
    expect(await setting(3)).toBe('3');
    expect(await setting()).toMatch(/^\d+$/);
  });
});
