import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { spring, springEasing } from './motion';

describe('springEasing', () => {
  const soft = springEasing(spring.soft);

  it('starts at 0, ends at exactly 1 and settles in about half a second', () => {
    expect(soft.css.startsWith('linear(0, ')).toBe(true);
    expect(soft.css.endsWith(', 1)')).toBe(true);
    expect(soft.duration).toBeGreaterThan(300);
    expect(soft.duration).toBeLessThan(800);
  });

  it('overshoots a hair, like the underdamped spring does, and never by much', () => {
    const values = (soft.css.match(/[\d.]+/g) ?? []).map(Number);
    expect(Math.max(...values)).toBeGreaterThan(1);
    expect(Math.max(...values)).toBeLessThan(1.02);
  });

  it('matches the copy in theme.css, so the CSS sheet and the Motion springs share one curve', () => {
    const css = readFileSync(resolve(__dirname, '../app/theme.css'), 'utf8');
    expect(css).toContain(`--ease-spring-soft: ${soft.css};`);
    expect(css).toContain(`--dur-spring-soft: ${soft.duration}ms;`);
  });
});
