/**
 * Fixed-decimal figures that never print a negative zero. Apart from `format.ts` so that
 * `strings.ts` can use them too without an import cycle.
 */

/** `toFixed`, without the minus sign on a value that rounds to zero. */
export function fixed(value: number, digits: number): string {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? text.replace('-', '') : text;
}

/** With an explicit sign, so a direction is never carried by colour alone; zero has none. */
export function signed(value: number, digits = 1): string {
  const text = Math.abs(value).toFixed(digits);
  if (Number(text) === 0) return text;
  return `${value > 0 ? '+' : '-'}${text}`;
}
