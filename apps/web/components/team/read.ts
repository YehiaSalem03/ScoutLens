/** Defensive readers for the loose `rows` / `kpis` records of a Card (the API owns their shape). */

export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

/** One decimal with an explicit sign, so a direction is never carried by colour alone. */
export function signed(n: number, digits = 1): string {
  return `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(digits)}`;
}

/** A style/hero figure in its unit: shares as percent, points to 1 dp, everything else 2 dp. */
export function formatStat(value: number, unit: string): string {
  if (unit === 'share') return `${(value * 100).toFixed(1)}%`;
  if (unit === 'points') return value.toFixed(1);
  return value.toFixed(2);
}
