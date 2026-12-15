/**
 * The eleven a team draws: its most-used announced formation, each slot filled by the player with
 * the most minutes in that exact StatsBomb position.
 *
 * Design position: pure functions over rows the service reads, so every rule is testable without a
 * database. The shape (which eleven positions) is the most common set of Starting XI positions in
 * the matches that used the formation; coordinates come from the shared position table. A slot
 * nobody played in falls back to a player of the same side and group, then the same group, and
 * never uses a player twice. A slot nobody can fill stays empty rather than guessing.
 */
import { pitchPositionOf, type PitchPosition, type PositionGroupId } from '@scoutlens/shared';

export interface FormationMatch {
  match_id: number;
  formation: string;
}

export interface StarterRow {
  match_id: number;
  start_position: string;
}

export interface PositionMinutes {
  player_id: number;
  position: string;
  minutes: number;
}

export interface XiSlot {
  slot_id: string;
  position: string;
  position_group: PositionGroupId;
  label: string;
  x: number;
  y: number;
  /** The occupant, or null when no one in the squad could fill it. */
  player_id: number | null;
  /** True when the occupant did not play this exact position. */
  fallback: boolean;
}

export interface Xi {
  /** Digits as stored, e.g. "442". */
  formation: string;
  /** Matches in the season that used it, and how many matches had a formation at all. */
  used: number;
  of: number;
  slots: XiSlot[];
}

/** The formation used in most matches; ties go to the lower string so the answer is stable. */
export function mostUsedFormation(
  rows: FormationMatch[],
): { formation: string; used: number } | null {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.formation, (counts.get(r.formation) ?? 0) + 1);
  let best: { formation: string; used: number } | null = null;
  for (const [formation, used] of counts) {
    if (!best || used > best.used || (used === best.used && formation < best.formation))
      best = { formation, used };
  }
  return best;
}

/**
 * The most common eleven positions among those matches (as a sorted list). Only full elevens
 * count; null when no match has one, so the caller can fall back.
 */
export function modalShape(starters: StarterRow[], matchIds: ReadonlySet<number>): string[] | null {
  const byMatch = new Map<number, string[]>();
  for (const s of starters) {
    if (!matchIds.has(s.match_id)) continue;
    const list = byMatch.get(s.match_id) ?? [];
    list.push(s.start_position);
    byMatch.set(s.match_id, list);
  }
  const counts = new Map<string, { shape: string[]; n: number }>();
  for (const list of byMatch.values()) {
    if (list.length !== 11 || list.some((p) => pitchPositionOf(p) === null)) continue;
    const shape = [...list].sort();
    const key = shape.join('|');
    const seen = counts.get(key);
    if (seen) seen.n += 1;
    else counts.set(key, { shape, n: 1 });
  }
  let best: { shape: string[]; n: number } | null = null;
  for (const c of counts.values()) {
    if (!best || c.n > best.n || (c.n === best.n && c.shape.join('|') < best.shape.join('|')))
      best = c;
  }
  return best?.shape ?? null;
}

interface Placed {
  position: string;
  pos: PitchPosition;
  x: number;
  y: number;
}

/** Slots for a shape: a position named twice is spread sideways so both are visible. */
function placeShape(shape: string[]): Placed[] {
  const byPosition = new Map<string, number>();
  for (const p of shape) byPosition.set(p, (byPosition.get(p) ?? 0) + 1);
  const seen = new Map<string, number>();
  const placed: Placed[] = [];
  for (const position of shape) {
    const pos = pitchPositionOf(position);
    if (!pos) continue;
    const total = byPosition.get(position) ?? 1;
    const k = seen.get(position) ?? 0;
    seen.set(position, k + 1);
    const spread = total > 1 ? (k - (total - 1) / 2) * 24 : 0;
    placed.push({ position, pos, x: Math.min(92, Math.max(8, pos.x + spread)), y: pos.y });
  }
  return placed;
}

const dist = (a: PitchPosition, b: PitchPosition): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Fills the shape. `squad` lists the players eligible for a slot (everyone with season minutes);
 * `spells` is their minutes per exact position.
 */
export function buildXi(
  formation: string,
  used: number,
  of: number,
  shape: string[],
  squad: ReadonlySet<number>,
  spells: PositionMinutes[],
): Xi {
  const placed = placeShape(shape);
  const taken = new Set<number>();
  const occupant: (number | null)[] = placed.map(() => null);
  const fallback: boolean[] = placed.map(() => false);

  // Exact position first: the biggest (slot, player) minutes claim wins, so one player never
  // fills two slots and a slot is not left to a smaller claim while a bigger one is free.
  const claims: { slot: number; player: number; minutes: number }[] = [];
  placed.forEach((p, slot) => {
    for (const s of spells) {
      if (s.position === p.position && squad.has(s.player_id) && s.minutes > 0)
        claims.push({ slot, player: s.player_id, minutes: s.minutes });
    }
  });
  claims.sort((a, b) => b.minutes - a.minutes || a.slot - b.slot || a.player - b.player);
  for (const c of claims) {
    if (occupant[c.slot] !== null || taken.has(c.player)) continue;
    occupant[c.slot] = c.player;
    taken.add(c.player);
  }

  // Then the closest position on the same side and in the same group, then the same group.
  const unfilled = placed.map((_, i) => i).filter((i) => occupant[i] === null);
  for (const tier of ['side', 'group'] as const) {
    for (const i of unfilled) {
      if (occupant[i] !== null) continue;
      const slot = placed[i] as Placed;
      let best: { player: number; d: number; minutes: number } | null = null;
      for (const s of spells) {
        if (taken.has(s.player_id) || !squad.has(s.player_id) || s.minutes <= 0) continue;
        const pos = pitchPositionOf(s.position);
        if (!pos || pos.group !== slot.pos.group) continue;
        if (tier === 'side' && pos.side !== slot.pos.side) continue;
        const d = tier === 'side' ? dist(pos, slot.pos) : 0;
        if (!best || d < best.d || (d === best.d && s.minutes > best.minutes))
          best = { player: s.player_id, d, minutes: s.minutes };
      }
      if (best) {
        occupant[i] = best.player;
        fallback[i] = true;
        taken.add(best.player);
      }
    }
  }

  // Ids keep the squad lab's `GROUP + rank` form, ranked left to right then back to front.
  const rank = new Map<number, number>();
  const nth = new Map<PositionGroupId, number>();
  placed
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.x - b.p.x || b.p.y - a.p.y)
    .forEach(({ p, i }) => {
      const n = (nth.get(p.pos.group) ?? 0) + 1;
      nth.set(p.pos.group, n);
      rank.set(i, n);
    });

  const slots: XiSlot[] = placed.map((p, i) => ({
    slot_id: `${p.pos.group}${rank.get(i)}`,
    position: p.position,
    position_group: p.pos.group,
    label: p.pos.label,
    x: p.x,
    y: p.y,
    player_id: occupant[i] ?? null,
    fallback: fallback[i] ?? false,
  }));
  slots.sort((a, b) => b.y - a.y || a.x - b.x);
  return { formation, used, of, slots };
}
