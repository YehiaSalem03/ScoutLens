/**
 * Chart colours as CSS variable references, never hex: charts follow the active theme (light,
 * dark, or the light print palette) without re-rendering. Six categorical colours in a fixed
 * order that never cycles; a seventh series should fold into "Other" (house style). The first
 * three are the magnet hues: red is the subject, blue the comparison, yellow the third.
 */
export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
] as const;

/** Chalk on slate: axes and gridlines are chalk-2 and the pitch line, text is chalk, never a series colour. */
export const CHART_NEUTRAL = {
  axis: 'var(--chalk-2)',
  grid: 'var(--line)',
  surface: 'var(--slate)',
  ink: 'var(--chalk)',
} as const;

/**
 * The one tooltip look: HTML tooltips (SVG marks, Radix hints) use the class, Recharts uses the
 * matching style object, so a hover reads the same on every chart.
 */
export const CHART_TOOLTIP_CLASS =
  'rounded-ctl border border-line-strong bg-slate-2 px-2 py-1 text-sm text-chalk';

export const chartTooltipStyle = {
  background: 'var(--slate-2)',
  border: '1px solid var(--line-strong)',
  borderRadius: 'var(--radius-ctl)',
  color: 'var(--chalk)',
  fontSize: 'var(--step--1)',
  padding: 'var(--space-1) var(--space-2)',
} as const;

export const chartTooltipProps = {
  contentStyle: chartTooltipStyle,
  labelStyle: { color: 'var(--chalk)', fontWeight: 600 },
  itemStyle: { color: 'var(--chalk)' },
  cursor: { fill: 'var(--slate-2)', opacity: 0.5 },
} as const;

export function seriesColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}

/** Sequential percentile ramp (low = muted chalk, high = good green), the same five steps as the legend. */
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
