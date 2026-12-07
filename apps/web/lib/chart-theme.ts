/**
 * Chart colours as CSS variable references, never hex: charts follow the active theme (dark, or
 * the light print palette) without re-rendering. Six categorical colours in a fixed order that
 * never cycles; a seventh series should fold into "Other" (house style).
 */
export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
] as const;

export const CHART_NEUTRAL = {
  axis: 'var(--ink-muted)',
  grid: 'var(--line)',
  surface: 'var(--surface)',
  ink: 'var(--ink)',
} as const;

export function seriesColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}

/**
 * Percentile (0-100, high = good after direction adjustment) to a status colour. Thresholds are
 * display bands, not model parameters: they only choose a colour, and the number is always shown
 * next to it so colour never carries the meaning alone.
 */
export function percentileColor(percentile: number | null): string {
  if (percentile === null) return 'var(--line)';
  if (percentile >= 75) return 'var(--positive)';
  if (percentile >= 40) return 'var(--chart-1)';
  if (percentile >= 20) return 'var(--warning)';
  return 'var(--negative)';
}
