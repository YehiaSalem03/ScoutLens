/** Defensive readers for the loose `rows` / `kpis` records of a Card (the API owns their shape). */

export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export { signed } from '@/lib/format';

/**
 * A style/hero figure in its unit: shares as percent, season points as whole numbers (a points
 * total is an integer), expected points and xG to 1 dp, everything else 2 dp.
 */
export function formatStat(value: number, unit: string, id = ''): string {
  if (unit === 'share') return `${(value * 100).toFixed(1)}%`;
  if (unit === 'points') return id === 'pts' ? String(Math.round(value)) : value.toFixed(1);
  if (unit === 'xG' && id.startsWith('xg_')) return value.toFixed(1);
  return value.toFixed(2);
}
