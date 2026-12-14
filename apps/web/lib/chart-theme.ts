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
 * The one tooltip look: HTML tooltips (chart readouts, SVG marks, Radix hints) use this class, so a
 * hover reads the same on every chart.
 */
export const CHART_TOOLTIP_CLASS =
  'rounded-ctl border border-line-strong bg-slate-2 px-2 py-1 text-sm text-chalk';

export function seriesColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}
