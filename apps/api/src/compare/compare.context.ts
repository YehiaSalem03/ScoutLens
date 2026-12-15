/**
 * Compare context: what the per-90 figures do not show, per player.
 *
 * Design position: availability, sample size and team role, each said as the data proves it.
 * "Missed" counts team league matches without an appearance; the data holds no reason, so the
 * screen says so, and the only injury evidence is a substitution coded as an injury. Sample
 * size comes from `metric_reliability`: a metric whose reliable length exceeds the player's
 * minutes is flagged, but only when a full season can make it reliable; a metric that needs more
 * than a season (or has no split-half signal at all) is "luck-heavy" and is said once for the
 * whole card instead. Facts are loaded by the service; this file only shapes them.
 */
import { keyMetricIds, metricById, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import { commonMetrics, type CompareCtx, type ComparedPlayer } from './compare.cards';

export type GameState = 'winning' | 'drawing' | 'losing';
export const GAME_STATES: readonly GameState[] = ['winning', 'drawing', 'losing'];

/** Raw reads for one player-season, set by the compare service. */
export interface PlayerFacts {
  teamMatches: number;
  apps: number;
  starts: number;
  injurySubs: number;
  penalties: number;
  npShots: number;
  npxg: number | null;
  teamNpShots: number;
  teamNpxg: number | null;
  /** state -> metric_id -> per-90 (null when no minutes in that state). */
  state: Record<GameState, Map<string, number | null>>;
  /** Minutes spent in each game state. */
  stateMinutes: Record<GameState, number>;
  /** metric_id -> minutes needed before the per-90 is reliable (null when it never is). */
  minutesToReliable: Map<string, number | null>;
  /** metric_id -> split-half correlation (null when it was not computed); a value <= 0 means no signal. */
  rHalf?: Map<string, number | null>;
}

export interface PlayerContext {
  apps: number;
  starts: number;
  team_matches: number;
  missed: number;
  injury_subs: number;
  minutes_share: number | null;
  age_at_start: number | null;
  penalties: number;
  npxg_share: number | null;
  shots_share: number | null;
  state: Record<GameState, Record<string, number | null>>;
  state_minutes: Record<GameState, number>;
  small_sample: string[];
  /** metric_id -> minutes needed before its per-90 is reliable, for each id in `small_sample`. */
  small_sample_need: Record<string, number>;
}

const round = (v: number, dp: number): number => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};

const share = (part: number | null, whole: number | null): number | null =>
  part === null || whole === null || whole <= 0 ? null : round(part / whole, 3);

/** Metric ids the compare table shows: ranked for every player, with a figure for at least one. */
function shownMetricIds(ctx: CompareCtx): string[] {
  return commonMetrics(ctx.players)
    .filter((m) =>
      ctx.players.some((p) => {
        const r = p.metrics.get(m.id);
        return r !== undefined && (m.kind === 'rate' ? r.total : r.per90) !== null;
      }),
    )
    .map((m) => m.id);
}

/** Minutes a full league season holds: the bar between a per-player flag and a shared note. */
const SEASON_MINUTES = TUNABLES.reliability.seasonMinutes.value;

/** A metric no single season can make reliable: it needs more than a season, or shows no signal. */
export function isLuckHeavy(f: PlayerFacts, id: string): boolean {
  const need = f.minutesToReliable.get(id);
  if (need !== null && need !== undefined) return need > SEASON_MINUTES;
  const r = f.rHalf?.get(id);
  return r !== null && r !== undefined && r <= 0;
}

/** Shown metrics that are luck-heavy for any of the compared players (one shared list). */
export function luckHeavyMetrics(
  ps: readonly ComparedPlayer[],
  shown: readonly string[],
): string[] {
  return shown.filter((id) => ps.some((p) => p.facts && isLuckHeavy(p.facts, id)));
}

export function buildPlayerContext(
  p: ComparedPlayer,
  shown: readonly string[],
): PlayerContext | null {
  const f = p.facts;
  if (!f) return null;
  const keys = (p.positionGroup ? keyMetricIds(p.positionGroup) : []).filter(
    (id) => metricById(id)?.gameState,
  );
  const state = (s: GameState): Record<string, number | null> =>
    Object.fromEntries(keys.map((id) => [id, f.state[s].get(id) ?? null]));
  const small = shown.filter((id) => {
    const need = f.minutesToReliable.get(id);
    return need !== null && need !== undefined && need <= SEASON_MINUTES && need > p.minutes;
  });
  return {
    apps: f.apps,
    starts: f.starts,
    team_matches: f.teamMatches,
    missed: Math.max(0, f.teamMatches - f.apps),
    injury_subs: f.injurySubs,
    minutes_share: share(p.minutes, f.teamMatches * 90),
    age_at_start: p.ageAtStart === null ? null : round(p.ageAtStart, 1),
    penalties: f.penalties,
    npxg_share: share(f.npxg, f.teamNpxg),
    shots_share: share(f.npShots, f.teamNpShots),
    state: { winning: state('winning'), drawing: state('drawing'), losing: state('losing') },
    state_minutes: {
      winning: round(f.stateMinutes.winning, 0),
      drawing: round(f.stateMinutes.drawing, 0),
      losing: round(f.stateMinutes.losing, 0),
    },
    small_sample: small,
    small_sample_need: Object.fromEntries(
      small.map((id) => [id, Math.round(f.minutesToReliable.get(id) as number)]),
    ),
  };
}

export function buildContextCard(ctx: CompareCtx): CardBuilder {
  const shown = shownMetricIds(ctx);
  const players = ctx.players.map((p) => ({
    player_id: p.playerId,
    name: p.name,
    short_name: p.shortName,
    team_name: p.teamName,
    comp_season: p.compSeason,
    position_group: p.positionGroup,
    minutes: p.minutes,
    context: buildPlayerContext(p, shown),
  }));
  const rows = players.flatMap((p) =>
    p.context ? [{ player_id: p.player_id, name: p.name, ...p.context }] : [],
  );
  return new CardBuilder({
    id: 'compare_context',
    title: "Context the stats don't show",
    type: 'table',
    subtitle: 'Availability, sample size, team role and game state',
    rows,
    emptyReason: rows.length
      ? null
      : 'No availability or team context could be read for these players.',
    meta: { players, luck_heavy: luckHeavyMetrics(ctx.players, shown) },
  });
}
