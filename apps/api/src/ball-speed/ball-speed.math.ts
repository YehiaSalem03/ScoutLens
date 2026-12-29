/**
 * Ranking the speed figures. A percentile is read within one competition-season and position
 * group, mid-rank as the pipeline's are. The similarity score needs the figure in units of its own
 * noise instead: how far from the group's mean, divided by how much the same player moves from one
 * half of his season to the other, so speed counts for no more than it can be trusted. Pure, so it
 * can be checked by hand. Only players with a similarity profile are ranked, never goalkeepers.
 */
import { TUNABLES, type PositionGroupId } from '@scoutlens/shared';

/** One player-season as the query reads it. Speeds stay in this file's inputs and go no further. */
export interface SpeedRow {
  comp_season: string;
  player_id: number;
  /** The group of the similarity profile; null when the player has none. */
  position_group: PositionGroupId | null;
  /** Carries counted. */
  runs: number;
  figure: number;
  /** The figure of each half of his season, null where that half has too few carries. */
  first: number | null;
  second: number | null;
}

/** All that leaves the API: never a speed. */
export interface SpeedFigure {
  percentile: number;
  /** Carries the figure rests on. */
  runs: number;
  /** Players it is ranked among. */
  pool_size: number;
}

export interface PlayerSpeed {
  runs: number;
  profiled: boolean;
  figure: SpeedFigure | null;
  /** z of the figure among the group's profiles, for explaining a pair. Null with no figure. */
  z: number | null;
  /** Distance from the group's mean in noise standard deviations, for the similarity score. */
  scaled: number | null;
}

export interface BallSpeed {
  of(compSeason: string, playerId: number): PlayerSpeed;
  /** Whether enough of the group has a figure for speed to join its similarity score. */
  counts(group: PositionGroupId): boolean;
}

const NONE: PlayerSpeed = { runs: 0, profiled: false, figure: null, z: null, scaled: null };

const key = (compSeason: string, playerId: number) => `${compSeason}|${playerId}`;
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

function grouped<T>(items: readonly T[], by: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = by(item);
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}

export function rankSpeeds(rows: readonly SpeedRow[], minCarries: number): BallSpeed {
  const minPool = TUNABLES.metrics.minPoolSize.value;
  const players = new Map<string, PlayerSpeed>(
    rows.map((r) => [
      key(r.comp_season, r.player_id),
      { ...NONE, runs: r.runs, profiled: r.position_group !== null },
    ]),
  );
  const ranked = rows.filter(
    (r) => r.position_group !== null && r.position_group !== 'GK' && r.runs >= minCarries,
  );

  for (const pool of grouped(ranked, (r) => `${r.comp_season}|${r.position_group}`).values()) {
    if (pool.length < minPool) continue;
    for (const r of pool) {
      const below = pool.filter((o) => o.figure < r.figure).length;
      const ties = pool.filter((o) => o.figure === r.figure).length;
      players.get(key(r.comp_season, r.player_id))!.figure = {
        percentile: ((below + 0.5 * ties) / pool.length) * 100,
        runs: r.runs,
        pool_size: pool.length,
      };
    }
  }

  // Across every loaded season, as the other dimensions of a similarity profile are.
  const counted = new Set<string>();
  for (const [group, members] of grouped(ranked, (r) => r.position_group as string)) {
    if (members.length < minPool) continue;
    const average = mean(members.map((r) => r.figure));
    const sd = Math.sqrt(mean(members.map((r) => (r.figure - average) ** 2)));
    const swings = members.flatMap((r) =>
      r.first === null || r.second === null ? [] : [(r.first - r.second) ** 2],
    );
    const noise = swings.length ? Math.sqrt(mean(swings) / 2) : 0;
    if (sd === 0 || noise === 0) continue;
    counted.add(group);
    for (const r of members) {
      const player = players.get(key(r.comp_season, r.player_id))!;
      player.z = (r.figure - average) / sd;
      player.scaled = (r.figure - average) / noise;
    }
  }

  return {
    of: (compSeason, playerId) => players.get(key(compSeason, playerId)) ?? NONE,
    counts: (group) => counted.has(group),
  };
}
