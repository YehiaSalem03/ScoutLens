/** Reading the loosely typed StatsBomb JSON. */

export type Json = Record<string, unknown>;

/** Type names whose detail object is keyed differently from the lowercased snake-case name. */
const DETAIL_KEY_ALIASES: Record<string, string> = { goal_keeper: 'goalkeeper' };

export function obj(value: unknown): Json | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : undefined;
}

/** The type-specific detail object of an event ("Pass" -> ev.pass, "Goal Keeper" -> ev.goalkeeper). */
export function detailOf(ev: Json, typeName: string): Json | undefined {
  const key = typeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return obj(ev[DETAIL_KEY_ALIASES[key] ?? key]);
}
