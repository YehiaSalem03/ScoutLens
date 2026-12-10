/**
 * Field coercion for upstream JSON: `num`, `opt`, `flag` (ported behaviour of the
 * skill's `_num/_opt/_flag`, re-specified as tests in coerce.test.ts).
 *
 * Design position: StatsBomb encodes "unknown" and "false" by ABSENCE, and the two
 * mean different things. An absent `body_part` on a pass is UNKNOWN (55 of 1,046
 * passes in the probe) and must become NULL, never a default foot. An absent
 * `under_pressure` is FALSE by the spec ("present only when true"). Collapsing both
 * into one default silently corrupts per-90 rates, so each has its own helper and
 * the choice is visible at every call site.
 */

/** Finite number, or null. Numeric strings are accepted because some feeds quote numbers. */
export function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Integer, or null: a fractional value is a data error and is not silently truncated. */
export function int(value: unknown): number | null {
  const n = num(value);
  return n !== null && Number.isInteger(n) ? n : null;
}

/** The value, or null when absent, null or an empty/blank string. */
export function opt<T>(value: T | null | undefined): T | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
}

/**
 * True only for literal `true`. Absence is false BY SPEC for StatsBomb's
 * present-only-when-true flags (`under_pressure`, `counterpress`, `first_time`).
 * Do not use this for a field where absence means unknown.
 */
export function flag(value: unknown): boolean {
  return value === true;
}

/** `{ id, name }` objects are everywhere in StatsBomb: the name, or null. */
export function nameOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const name = (value as { name?: unknown }).name;
  return typeof name === 'string' && name.trim() !== '' ? name : null;
}

/** The numeric id of an `{ id, name }` object, or null. */
export function idOf(value: unknown): number | null {
  if (typeof value !== 'object' || value === null) return null;
  return int((value as { id?: unknown }).id);
}

/** `[x, y, ...]` as a pair of finite numbers, or null when malformed. */
export function point(value: unknown): { x: number; y: number } | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const x = num(value[0]);
  const y = num(value[1]);
  return x === null || y === null ? null : { x, y };
}

/**
 * `[x, y, z?]`: the pair plus the height. A shot's end location is 3D (z is how high it
 * crossed the goal line); a pass or carry end is 2D, so `z` is null there, never 0.
 */
export function point3(value: unknown): { x: number; y: number; z: number | null } | null {
  const p = point(value);
  if (!p) return null;
  return { ...p, z: Array.isArray(value) && value.length >= 3 ? num(value[2]) : null };
}

/**
 * Counts how often each coerced field was present, so a standardise run can print
 * NULL rates per field. docs/DATA_EXPANSION.md step 4: a jump versus the previous
 * scope's rate means a new upstream trap, and this is how it gets noticed.
 */
export class CoercionStats {
  private readonly counts = new Map<string, { total: number; nulls: number }>();

  record(field: string, present: boolean): void {
    const entry = this.counts.get(field) ?? { total: 0, nulls: 0 };
    entry.total += 1;
    if (!present) entry.nulls += 1;
    this.counts.set(field, entry);
  }

  report(): { field: string; total: number; nulls: number; nullRate: number }[] {
    return [...this.counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([field, { total, nulls }]) => ({
        field,
        total,
        nulls,
        nullRate: total === 0 ? 0 : nulls / total,
      }));
  }
}
