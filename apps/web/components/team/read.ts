/** Defensive readers for the loose `rows` / `kpis` records of a Card (the API owns their shape). */

export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export { signed } from '@/lib/format';

/** A style/hero figure in its unit: shares as percent, points to 1 dp, everything else 2 dp. */
export function formatStat(value: number, unit: string): string {
  if (unit === 'share') return `${(value * 100).toFixed(1)}%`;
  if (unit === 'points') return value.toFixed(1);
  return value.toFixed(2);
}
