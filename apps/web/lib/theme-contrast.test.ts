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
/** `fg` at `alpha` over `bg`, as the soft status pills are drawn. */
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
  const surfaces = ['board', 'slate', 'slate-2'] as const;
  const status = ['success', 'warn', 'danger', 'neutral'] as const;

  it.each(['chalk', 'chalk-2', ...status])('%s text is at least 4.5:1 on every surface', (name) => {
    for (const s of surfaces)
      expect(ratio(t[name]!, t[s]!), `${name} on ${s}`).toBeGreaterThanOrEqual(4.5);
  });

  it('the marker (primary action) text and fill are readable', () => {
    for (const s of surfaces)
      expect(ratio(t['marker']!, t[s]!), `marker on ${s}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['marker-ink']!, t['marker']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['marker-ink']!, t['marker-hover']!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(status)('%s text stays 4.5:1 on its own 12% pill background', (name) => {
    for (const s of ['slate', 'slate-2'] as const) {
      expect(
        ratio(t[name]!, over(t[name]!, t[s]!, 0.12)),
        `${name} on soft ${s}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('magnet ink is 4.5:1 on every magnet fill', () => {
    for (const fill of ['magnet-red', 'magnet-blue', 'magnet-neutral'])
      expect(ratio(t['magnet-ink']!, t[fill]!), `magnet-ink on ${fill}`).toBeGreaterThanOrEqual(
        4.5,
      );
    expect(ratio(t['magnet-yellow-ink']!, t['magnet-yellow']!)).toBeGreaterThanOrEqual(4.5);
  });

  it('the status colours are never the series hues', () => {
    const series = ['magnet-red', 'magnet-blue', 'magnet-yellow'].map((n) => t[n]);
    for (const n of status) expect(series, `${n} reuses a series hue`).not.toContain(t[n]);
  });

  it('magnets, chart series, percentile steps and control borders are at least 3:1 as marks', () => {
    const marks = [1, 2, 3, 4, 5, 6]
      .map((i) => `chart-${i}`)
      .concat(
        [1, 2, 3, 4, 5].map((i) => `pct-${i}`),
        ['line-strong', 'magnet-red', 'magnet-blue', 'magnet-yellow'],
      );
    for (const name of marks) {
      for (const s of ['slate', 'slate-2'] as const)
        expect(ratio(t[name]!, t[s]!), `${name} on ${s}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('chart series 1-3 are the magnet hues', () => {
    expect(t['chart-1']).toBe(t['magnet-red']);
    expect(t['chart-2']).toBe(t['magnet-blue']);
    expect(t['chart-3']).toBe(t['magnet-yellow']);
  });
});

describe('theme.css', () => {
  it('defines the dark tokens only on screen, so print always gets the light set', () => {
    expect(css).toMatch(/@media screen\s*\{\s*:root\.dark:not\(\.print\)/);
    expect(css).not.toMatch(/@media print/);
  });

  it('has a type scale with no duplicate step sizes', () => {
    const steps = [...css.matchAll(/--step-(-?\d):\s*([\d.]+rem)/g)].map((m) => m[2]);
    expect(steps).toHaveLength(6);
    expect(new Set(steps).size).toBe(steps.length);
  });
});
