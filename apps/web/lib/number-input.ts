/** Parses a numeric input; empty or invalid clears the filter instead of sending NaN. */
export function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
