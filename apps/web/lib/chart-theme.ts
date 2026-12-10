/**
 * Chart colours as CSS variable references, never hex: charts follow the active theme (light,
 * dark, or the light print palette) without re-rendering. Six categorical colours in a fixed
 * order that never cycles; a seventh series should fold into "Other" (house style).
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

/**
 * The one tooltip look: HTML tooltips (SVG marks, Radix hints) use the class, Recharts uses the
 * matching style object, so a hover reads the same on every chart.
 */
export const CHART_TOOLTIP_CLASS =
  'rounded-md border border-line-strong bg-surface-raised px-2 py-1 text-xs text-ink shadow-lg';

export const chartTooltipStyle = {
  background: 'var(--surface-raised)',
  border: '1px solid var(--line-strong)',
  borderRadius: 6,
  color: 'var(--ink)',
  fontSize: 12,
  padding: '4px 8px',
  boxShadow: '0 4px 12px rgb(0 0 0 / 0.25)',
} as const;

export const chartTooltipProps = {
  contentStyle: chartTooltipStyle,
  labelStyle: { color: 'var(--ink)', fontWeight: 600 },
  itemStyle: { color: 'var(--ink)' },
  cursor: { fill: 'var(--surface-raised)', opacity: 0.5 },
} as const;

export function seriesColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}

/** Sequential percentile ramp (low = muted, high = brand), the same five steps as the legend. */
export const PERCENTILE_RAMP = [
  'var(--pct-1)',
  'var(--pct-2)',
  'var(--pct-3)',
  'var(--pct-4)',
  'var(--pct-5)',
] as const;

/**
 * Percentile (0-100, high = good after direction adjustment) to a step on the sequential ramp.
 * The step only chooses a shade: the number is always shown beside the bar, so colour never
 * carries the value alone. `null` (pool too small) gets the neutral line colour.
 */
export function percentileColor(percentile: number | null): string {
  if (percentile === null) return 'var(--line-strong)';
  const step = Math.min(PERCENTILE_RAMP.length - 1, Math.max(0, Math.floor(percentile / 20)));
  return PERCENTILE_RAMP[step] ?? PERCENTILE_RAMP[0];
}
