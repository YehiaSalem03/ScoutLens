/**
 * Compare cards: the radar overlay, the metric table and the shot maps for 2-3 players.
 *
 * A comparison is only as honest as its axes. The overlay draws a metric only
 * if EVERY player has a percentile on it (an axis one player lacks would draw as a zero for
 * them), and players from different position groups are compared on the metrics all their
 * groups are ranked on, with the caveat stated: a centre-back's percentile is against centre-
 * backs, a striker's against strikers, so on mixed groups the overlay reads "best of his own
 * position" rather than a head-to-head. The metric table names the leader of each row from the
 * raw figure and the metric's polarity (never from the percentile, which is group-relative).
 *
 * Speed on the ball is the exception: only its percentile is ever shown, so it has a leader only
 * between players of one position group, and it takes a spoke and a row of its own when every
 * player has a figure.
 */
import {
  BALL_SPEED,
  keyMetricIds,
  METRICS_CATALOG,
  ordinal,
  TUNABLES,
  type MetricDef,
  type PositionGroupId,
} from '@scoutlens/shared';
import type { SpeedFigure } from '../ball-speed/ball-speed.math';
import type { Db } from '../data/duckdb.service';
import { CardBuilder } from '../cards/card';
import { groupPoolLabel } from '../players/rating-card';
import type { PlayerFacts } from './compare.context';

export interface MetricRow {
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
  pool_size: number;
}

export interface ComparedPlayer {
  playerId: number;
  /** The known name (nickname when there is one), never the legal name. */
  name: string;
  /** Last word of the known name: "Agüero". */
  shortName: string;
  teamName: string | null;
  compSeason: string;
  positionGroup: PositionGroupId | null;
  /** The player's role in that group, written from the cluster centroid; NULL when none is assigned. */
  roleLabel: string | null;
  minutes: number;
  metrics: Map<string, MetricRow>;
  /** Age at the start of the competition-season; null when the birth date is unknown. */
  ageAtStart: number | null;
  /** Speed on the ball, ranked; absent or null for a goalkeeper and a player with too few runs. */
  speed?: SpeedFigure | null;
  /** Availability and team context; set by the service, absent in unit tests. */
  facts?: PlayerFacts;
}

export interface CompareCtx {
  db: Db;
  players: readonly ComparedPlayer[];
}

const PITCH = { length: 120, width: 80, frame: 'statsbomb', attacking: 'right' } as const;

const playersMeta = (ctx: CompareCtx) =>
  ctx.players.map((p) => ({
    player_id: p.playerId,
    name: p.name,
    short_name: p.shortName,
    team_name: p.teamName,
    comp_season: p.compSeason,
    position_group: p.positionGroup,
    role_label: p.roleLabel,
    minutes: p.minutes,
  }));

/** Catalog metrics ranked for every player's group, key metrics of the first player's group first. */
export function commonMetrics(players: readonly ComparedPlayer[]): MetricDef[] {
  const groups = players.map((p) => p.positionGroup);
  if (groups.some((g) => g === null)) return [];
  // Panel metrics are shown on the profile only, so the comparison and its verdict stay on the core set.
  const shared = METRICS_CATALOG.filter(
    (m) => m.panel === null && groups.every((g) => m.groups.includes(g as PositionGroupId)),
  );
  const first = groups[0] as PositionGroupId;
  const key = new Set(keyMetricIds(first));
  return [...shared.filter((m) => key.has(m.id)), ...shared.filter((m) => !key.has(m.id))];
}

function mixedGroupCaveat(ctx: CompareCtx): string | null {
  const groups = new Set(ctx.players.map((p) => p.positionGroup));
  return groups.size > 1
    ? 'These players are in different position groups. Percentiles are each against their own group, and only metrics ranked for every group are shown.'
    : null;
}

/**
 * The notice for a holding midfielder beside a box-to-box player or playmaker: they do different
 * jobs. A player between roles counts as neither, so two of a kind and in-between pairs get none.
 */
export async function roleNotice(ctx: CompareCtx): Promise<string | null> {
  const midfielders = ctx.players.filter((p) => p.positionGroup === 'DM_CM');
  if (midfielders.length < 2) return null;
  const sixes: string[] = [];
  const eights: string[] = [];
  for (const p of midfielders) {
    const [rating] = await ctx.db.all<{ rating_group: string; between_roles: boolean }>(
      `SELECT rating_group, between_roles FROM player_rating
       WHERE comp_season = ? AND player_id = ? AND is_primary`,
      [p.compSeason, p.playerId],
    );
    if (!rating || rating.between_roles) continue;
    (rating.rating_group === 'MID6' ? sixes : eights).push(p.name);
  }
  return jobsNotice(sixes, eights);
}

export const DIFFERENT_JOBS = 'They do different jobs, so read the figures with that in mind.';

/** The wording of that notice, which the chat gives too; null unless both jobs are there. */
export function jobsNotice(sixes: readonly string[], eights: readonly string[]): string | null {
  if (sixes.length === 0 || eights.length === 0) return null;
  const as = (names: readonly string[], one: string, many: string) =>
    `${names.join(' and ')} ${names.length === 1 ? `plays as ${one}` : `play as ${many}`}`;
  return `${as(sixes, 'a holding midfielder (6)', 'holding midfielders (6)')}; ${as(eights, 'a box-to-box player or playmaker (8)', 'box-to-box players or playmakers (8)')}. ${DIFFERENT_JOBS}`;
}

function mixedCompCaveat(ctx: CompareCtx): string | null {
  return new Set(ctx.players.map((p) => p.compSeason)).size > 1
    ? 'These players are read from different competition-seasons; percentiles are each within their own.'
    : null;
}

/** What a row or a spoke needs of a metric; speed on the ball is not in the catalog. */
type Axis = Pick<MetricDef, 'id' | 'label' | 'unit'>;

const SPEED_AXIS: Axis = { id: BALL_SPEED.id, label: BALL_SPEED.label, unit: 'percentile' };

const everyoneHasSpeed = (players: readonly ComparedPlayer[]): boolean =>
  players.every((p) => p.speed);

/** A player's percentile on an axis and the players it is read against. */
function standing(p: ComparedPlayer, id: string) {
  const r = id === BALL_SPEED.id ? p.speed : p.metrics.get(id);
  const size = r?.pool_size ?? null;
  return {
    percentile: r?.percentile ?? null,
    pool_size: size,
    pool_label:
      size === null || p.positionGroup === null ? null : groupPoolLabel(p.positionGroup, size),
  };
}

/** The axis where the players are furthest apart, in words: the one place a reader should look first. */
function radarInsight(players: readonly ComparedPlayer[], axes: readonly Axis[]): string {
  let widest: {
    label: string;
    hi: ComparedPlayer;
    lo: ComparedPlayer;
    hiPct: number;
    loPct: number;
  } | null = null;
  for (const axis of axes) {
    const ranked = players
      .map((p) => ({ p, pct: standing(p, axis.id).percentile }))
      .filter((r): r is { p: ComparedPlayer; pct: number } => r.pct !== null)
      .sort((a, b) => b.pct - a.pct);
    const hi = ranked[0];
    const lo = ranked[ranked.length - 1];
    if (!hi || !lo || hi === lo) continue;
    if (!widest || hi.pct - lo.pct > widest.hiPct - widest.loPct) {
      widest = { label: axis.label, hi: hi.p, lo: lo.p, hiPct: hi.pct, loPct: lo.pct };
    }
  }
  return widest && widest.hiPct > widest.loPct
    ? `Widest gap: ${widest.label}, ${widest.hi.name} at the ${ordinal(Math.round(widest.hiPct))} percentile against ${widest.lo.name} at the ${ordinal(Math.round(widest.loPct))}.`
    : '';
}

/** "A leads 6 of 11 metrics; B leads 3." Counts only rows that have a leader, so a tie or neutral row is nobody's. */
function leadsInsight(
  players: readonly ComparedPlayer[],
  leaders: readonly (number | null)[],
): string {
  const counted = leaders.filter((l): l is number => l !== null);
  if (counted.length === 0) return '';
  const parts = players
    .map((p) => ({ name: p.name, leads: counted.filter((l) => l === p.playerId).length }))
    .sort((a, b) => b.leads - a.leads)
    .map((p) => `${p.name} leads ${p.leads}`);
  return `${parts.join('; ')} of ${counted.length} metric${counted.length === 1 ? '' : 's'} with a clear leader.`;
}

/**
 * Each player's figure on its own numeric field of the row, named after the player, so the
 * narration fact walk (which reads top-level numbers) can cite "Goals per 90, Mohamed Salah"
 * without the card repeating the nested `values` array a second time.
 */
function figuresByName(
  players: readonly ComparedPlayer[],
  values: readonly { player_id: number; value: number | null }[],
): Record<string, number> {
  const names = players.map((p) => p.name);
  const out: Record<string, number> = {};
  for (const v of values) {
    const player = players.find((p) => p.playerId === v.player_id);
    if (!player || v.value === null) continue;
    // Two players can share a name; the id keeps their keys apart.
    out[
      names.filter((n) => n === player.name).length > 1
        ? `${player.name} #${player.playerId}`
        : player.name
    ] = v.value;
  }
  return out;
}

export async function buildRadarOverlay(ctx: CompareCtx): Promise<CardBuilder> {
  const notice = await roleNotice(ctx);
  const base = {
    id: 'radar_overlay',
    title: 'Radar comparison',
    type: 'radar' as const,
    subtitle: "Percentile within each player's position group, whole competition-season",
    meta: { players: playersMeta(ctx), scale: { min: 0, max: 100 }, role_notice: notice },
  };
  const metrics = commonMetrics(ctx.players).filter(
    (m) =>
      m.polarity !== 'neutral' && ctx.players.every((p) => p.metrics.get(m.id)?.percentile != null),
  );
  // Speed is added after the cap, so it never pushes another spoke out.
  const axes: Axis[] = [
    ...metrics.slice(0, TUNABLES.player.radarMaxAxes.value),
    ...(everyoneHasSpeed(ctx.players) ? [SPEED_AXIS] : []),
  ];
  if (axes.length < TUNABLES.player.radarMinAxes.value) {
    return new CardBuilder({
      ...base,
      emptyReason: `Only ${axes.length} metric(s) have a percentile for every player; a radar needs ${TUNABLES.player.radarMinAxes.value}. Percentiles need ${TUNABLES.metrics.minPoolSize.value} qualifying players in the position group and the minutes bar.`,
    });
  }
  const card = new CardBuilder({
    ...base,
    insight: radarInsight(ctx.players, axes),
    labels: axes.map((a) => a.label),
    series: ctx.players.map((p) => ({
      name: p.name,
      player_id: p.playerId,
      values: axes.map((a) => standing(p, a.id).percentile as number),
    })),
    rows: axes.map((a) => ({
      metric_id: a.id,
      label: a.label,
      unit: a.unit,
      values: ctx.players.map((p) => ({
        player_id: p.playerId,
        ...standing(p, a.id),
        per90: p.metrics.get(a.id)?.per90 ?? null,
        total: p.metrics.get(a.id)?.total ?? null,
      })),
    })),
  });
  return card.note(notice).note(mixedGroupCaveat(ctx)).note(mixedCompCaveat(ctx));
}

/** The leader of a metric row from the raw figures, or null (neutral metric, a missing value, or a tie). */
export function leaderOf(
  def: Pick<MetricDef, 'polarity'>,
  values: readonly { player_id: number; value: number | null }[],
): number | null {
  if (def.polarity === 'neutral') return null;
  const present = values.filter((v): v is { player_id: number; value: number } => v.value !== null);
  if (present.length < 2) return null;
  const sorted = [...present].sort((a, b) =>
    def.polarity === 'higher_better' ? b.value - a.value : a.value - b.value,
  );
  return (sorted[0] as { value: number }).value === (sorted[1] as { value: number }).value
    ? null
    : (sorted[0] as { player_id: number }).player_id;
}

/** The speed row: a percentile is the figure, and only one position group can be led. */
function speedRow(players: readonly ComparedPlayer[]) {
  const values = players.map((p) => ({
    player_id: p.playerId,
    value: p.speed?.percentile ?? null,
    total: null,
    runs: p.speed?.runs ?? null,
    ...standing(p, BALL_SPEED.id),
  }));
  const oneGroup = new Set(players.map((p) => p.positionGroup)).size === 1;
  return {
    metric_id: BALL_SPEED.id,
    label: BALL_SPEED.label,
    unit: 'percentile',
    kind: 'percentile',
    polarity: 'higher_better',
    key: false,
    leader_player_id: oneGroup ? leaderOf({ polarity: 'higher_better' }, values) : null,
    values,
    ...figuresByName(players, values),
  };
}

export async function buildMetricTable(ctx: CompareCtx): Promise<CardBuilder> {
  const notice = await roleNotice(ctx);
  const base = {
    id: 'metric_table',
    title: 'Metric comparison',
    type: 'table' as const,
    subtitle:
      'Per-90 figures (rates in %), with the leader of each row; percentile is within the position group',
    meta: { players: playersMeta(ctx), role_notice: notice },
  };
  const metrics = commonMetrics(ctx.players);
  const catalogRows = metrics.flatMap((m) => {
    const values = ctx.players.map((p) => {
      const r = p.metrics.get(m.id);
      // A rate's figure is its `total` (a percentage); per-90 metrics use per90.
      const value = r ? (m.kind === 'rate' ? r.total : r.per90) : null;
      return {
        player_id: p.playerId,
        value,
        total: r?.total ?? null,
        percentile: r?.percentile ?? null,
        pool_size: r?.pool_size ?? null,
      };
    });
    if (values.every((v) => v.value === null)) return [];
    return [
      {
        metric_id: m.id,
        label: m.label,
        unit: m.unit,
        kind: m.kind,
        polarity: m.polarity,
        key: ctx.players.some(
          (p) => p.positionGroup !== null && m.keyFor.includes(p.positionGroup),
        ),
        leader_player_id: leaderOf(m, values),
        values,
        ...figuresByName(ctx.players, values),
      },
    ];
  });
  const rows = [...catalogRows, ...(everyoneHasSpeed(ctx.players) ? [speedRow(ctx.players)] : [])];
  if (rows.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'None of these players has published per-90 figures (under the minutes bar), or they share no ranked metrics.',
    });
  }
  return new CardBuilder({
    ...base,
    rows,
    insight: leadsInsight(
      ctx.players,
      rows.map((r) => r.leader_player_id),
    ),
  })
    .note(notice)
    .note(mixedGroupCaveat(ctx))
    .note(mixedCompCaveat(ctx));
}

export async function buildShotMaps(ctx: CompareCtx): Promise<CardBuilder> {
  const cap = TUNABLES.compare.shotMapMaxRowsPerPlayer.value;
  const rows: Record<string, unknown>[] = [];
  const series: Record<string, unknown>[] = [];
  let truncated = 0;
  for (const p of ctx.players) {
    const shots = await ctx.db.all<Record<string, unknown>>(
      `SELECT event_id::VARCHAR AS event_id, match_id::INTEGER AS match_id, minute, x, y, xg, outcome, is_goal, is_penalty, body_part, shot_type,
              (count(*) OVER ())::INTEGER AS total,
              (sum(CASE WHEN is_goal THEN 1 ELSE 0 END) OVER ())::INTEGER AS goals,
              sum(xg) OVER () AS xg_sum
       FROM shots
       WHERE player_id = ? AND match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)
       ORDER BY xg DESC NULLS LAST, match_id, minute LIMIT ${cap}`,
      [p.playerId, p.compSeason],
    );
    // The window columns repeat on every row; read them from the first and keep the rest as the point.
    const first = shots[0];
    const total = Number(first?.['total'] ?? 0);
    rows.push(
      ...shots.map(({ total: _t, goals: _g, xg_sum: _x, ...point }) => ({
        ...point,
        player_id: p.playerId,
      })),
    );
    if (total > shots.length) truncated += 1;
    series.push({
      name: p.name,
      player_id: p.playerId,
      shots: total,
      shown: shots.length,
      goals: Number(first?.['goals'] ?? 0),
      xg: (first?.['xg_sum'] as number | null | undefined) ?? null,
    });
  }
  const card = new CardBuilder({
    id: 'shot_maps',
    title: 'Shot maps',
    type: 'shot_map',
    subtitle: 'Every shot of the competition-season, by player; size is xG',
    series,
    rows,
    emptyReason: rows.length
      ? null
      : 'None of these players took a shot in the selected competition-season.',
    meta: { pitch: PITCH, players: playersMeta(ctx), per_player_cap: cap },
  });
  if (truncated > 0) {
    card.note(
      `Each player's map shows at most ${cap} shots, highest xG first; ${truncated} player(s) had more.`,
    );
  }
  return card.note(mixedCompCaveat(ctx));
}
