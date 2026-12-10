import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Parses `--token: #hex;` pairs out of one CSS block. */
function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g))
    out[m[1] as string] = m[2] as string;
  return out;
}

const css = readFileSync(resolve(__dirname, '../app/theme.css'), 'utf8');
const lightBlock = css.slice(css.indexOf(':root {'), css.indexOf('@media screen'));
const darkBlock = css.slice(css.indexOf(':root.dark:not(.print)'), css.indexOf('@theme inline'));
const LIGHT = tokens(lightBlock);
const DARK = { ...LIGHT, ...tokens(darkBlock) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `fg` at `alpha` over `bg`, as the soft badge backgrounds are drawn. */
function over(fg: string, bg: string, alpha: number): string {
  const ch = (i: number) =>
    Math.round(
      parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha),
    );
  return `#${[1, 3, 5].map((i) => ch(i).toString(16).padStart(2, '0')).join('')}`;
}

describe.each([
  ['light', LIGHT],
  ['dark', DARK],
] as const)('%s theme contrast (WCAG AA)', (_name, t) => {
  const surfaces = ['canvas', 'surface', 'surface-raised'] as const;
  const text = [
    'ink',
    'ink-muted',
    'brand-500',
    'positive',
    'negative',
    'warning',
    'info',
    'ai-accent',
  ] as const;

  it.each(text)('%s text is at least 4.5:1 on every surface', (name) => {
    for (const s of surfaces)
      expect(ratio(t[name]!, t[s]!), `${name} on ${s}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['brand-500', 'positive', 'negative', 'warning', 'info', 'ai-accent'] as const)(
    '%s text stays 4.5:1 on its own 12% badge background',
    (name) => {
      for (const s of ['surface', 'surface-raised'] as const) {
        expect(
          ratio(t[name]!, over(t[name]!, t[s]!, 0.12)),
          `${name} on soft ${s}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it('button text is 4.5:1 on the brand fill, in both states', () => {
    expect(ratio(t['on-brand']!, t['brand-500']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['on-brand']!, t['brand-600']!)).toBeGreaterThanOrEqual(4.5);
  });

  it('chart, percentile and control-border colours are at least 3:1 as marks', () => {
    const marks = [1, 2, 3, 4, 5, 6]
      .map((i) => `chart-${i}`)
      .concat(
        [1, 2, 3, 4, 5].map((i) => `pct-${i}`),
        ['line-strong'],
      );
    for (const name of marks) {
      for (const s of ['surface', 'surface-raised'] as const)
        expect(ratio(t[name]!, t[s]!), `${name} on ${s}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('theme.css', () => {
  it('defines the dark tokens only on screen, so print always gets the light set', () => {
    expect(css).toMatch(/@media screen\s*\{\s*:root\.dark:not\(\.print\)/);
    expect(css).not.toMatch(/@media print/);
  });
});
