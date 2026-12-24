/**
 * Pitch cards: the points behind the profile's shot map, heatmap, pass map and defensive map.
 *
 * Design position: points go in `rows` and geometry in `meta` (PLAN §1); the envelope is
 * unchanged. Coordinates are the StatsBomb frame in the acting team's own direction (120 x 80,
 * attacking toward x = 120), so a player's season overlays without flipping.
 *
 * A full season can hold more passes than an SVG should draw, so rows are capped at
 * `pitchMaxRows` and the cap is never silent: `meta.total_rows`, `meta.shown_rows`,
 * `meta.truncated` and a caveat say how many were left out and by which rule. The rule is
 * deterministic (same data, same rows): shots keep the highest xG, passes keep progressive
 * ones first, defensive actions keep a hash-ordered sample so they are not all from August.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Db } from '../data/duckdb.service';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';
import type { PitchKind } from './players.schemas';

const PITCH = { length: 120, width: 80, frame: 'statsbomb', attacking: 'right' } as const;
/** Heatmap grid: 24 x 16 bins of 5 yards (PLAN §6 heatmap_bins). */
const HEATMAP_GRID = { cols: 24, rows: 16 } as const;

const IN_COMP = `match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)`;

interface PitchSpec {
  id: string;
  title: string;
  type: 'shot_map' | 'heatmap' | 'pass_map' | 'defensive_map';
  subtitle: string;
  sql: string;
  /** Plain statement of which rows survive the cap. */
  selection: string;
  noneReason: string;
}

const LIMIT_PLACEHOLDER = '__LIMIT__';

const SPECS: Record<Exclude<PitchKind, 'touches'>, PitchSpec> = {
  shots: {
    id: 'shot_map',
    title: 'Shot map',
    type: 'shot_map',
    subtitle: 'Every shot of the competition-season; size is xG',
    sql: `SELECT event_id::VARCHAR AS event_id, match_id::INTEGER AS match_id, minute,
                 (SELECT e.idx FROM events e WHERE e.event_id = shots.event_id AND e.type = 'Shot')::INTEGER AS idx, x, y, xg, xgot, xg_why, outcome, is_goal, is_penalty, body_part, shot_type,
                 (count(*) OVER ())::INTEGER AS total
          FROM shots WHERE player_id = ? AND ${IN_COMP}
          ORDER BY xg DESC NULLS LAST, match_id, minute LIMIT ${LIMIT_PLACEHOLDER}`,
    selection: 'highest xG first',
    noneReason: 'The player took no shots in this competition-season.',
  },
  passes: {
    id: 'pass_map',
    title: 'Pass map',
    type: 'pass_map',
    subtitle: 'Passes; progressive passes are marked',
    sql: `SELECT event_id::VARCHAR AS event_id, match_id::INTEGER AS match_id, minute, x, y, end_x, end_y, outcome, coalesce(is_progressive, FALSE) AS is_progressive, xt_added, recipient_id,
                 (count(*) OVER ())::INTEGER AS total
          FROM events WHERE type = 'Pass' AND player_id = ? AND ${IN_COMP}
          ORDER BY coalesce(is_progressive, FALSE) DESC, xt_added DESC NULLS LAST, match_id, idx LIMIT ${LIMIT_PLACEHOLDER}`,
    selection: 'progressive passes first, then by threat added (xT)',
    noneReason: 'The player made no passes in this competition-season.',
  },
  creation: {
    id: 'chances_created',
    title: 'Chances created',
    type: 'pass_map',
    subtitle: 'Passes that led to a shot; filled arrows are assists, size is the shot xG',
    sql: `SELECT p.event_id::VARCHAR AS event_id, p.match_id::INTEGER AS match_id, p.minute, p.x, p.y, p.end_x, p.end_y,
                 s.xg AS shot_xg, s.is_goal AS is_assist, coalesce(s.xg >= ${TUNABLES.match.bigChanceXg.value}, FALSE) AS is_big_chance,
                 (count(*) OVER ())::INTEGER AS total
          FROM shots s JOIN events p ON p.event_id = s.key_pass_id
          WHERE p.player_id = ? AND p.match_id IN (SELECT m.match_id FROM matches m WHERE m.comp_season = ?)
          ORDER BY s.is_goal DESC, s.xg DESC NULLS LAST, p.match_id, p.idx LIMIT ${LIMIT_PLACEHOLDER}`,
    selection: 'assists first, then by the xG of the shot',
    noneReason: 'No pass of the player led to a shot in this competition-season.',
  },
  defensive: {
    id: 'defensive_map',
    title: 'Defensive actions',
    type: 'defensive_map',
    subtitle: 'Tackles, interceptions, blocks, clearances and recoveries (pressures are not drawn)',
    sql: `SELECT event_id::VARCHAR AS event_id, match_id::INTEGER AS match_id, minute, x, y, type, outcome,
                 (count(*) OVER ())::INTEGER AS total
          FROM events
          WHERE player_id = ? AND ${IN_COMP}
            AND (type IN ('Block', 'Clearance', 'Ball Recovery') OR (type IN ('Duel', 'Interception') AND outcome IS NOT NULL))
          ORDER BY hash(event_id) LIMIT ${LIMIT_PLACEHOLDER}`,
    selection: 'a fixed pseudo-random sample, so the whole season is represented',
    noneReason: 'The player made no recorded defensive actions in this competition-season.',
  },
};

export async function buildPitchCard(ctx: PlayerCtx, kind: PitchKind): Promise<CardBuilder> {
  return kind === 'touches' ? heatmapCard(ctx) : rowsCard(ctx, SPECS[kind]);
}

async function rowsCard(ctx: PlayerCtx, spec: PitchSpec): Promise<CardBuilder> {
  const cap = TUNABLES.player.pitchMaxRows.value;
  const rows = await ctx.db.all<Record<string, unknown> & { total: number }>(
    spec.sql.replace(LIMIT_PLACEHOLDER, String(cap)),
    [ctx.playerId, ctx.compSeason],
  );
  const total = rows[0]?.total ?? 0;
  const points = rows.map(({ total: _t, ...rest }) => rest);
  const card = new CardBuilder({
    id: spec.id,
    title: spec.title,
    type: spec.type,
    subtitle: spec.subtitle,
    rows: points,
    emptyReason: points.length ? null : spec.noneReason,
    meta: {
      pitch: PITCH,
      comp_season: ctx.compSeason,
      total_rows: total,
      shown_rows: points.length,
      truncated: total > points.length,
      selection: spec.selection,
    },
  });
  if (total > points.length) {
    card.note(
      `Showing ${points.length} of ${total} (${spec.selection}); the rest are left out to keep the map readable.`,
    );
  }
  return card;
}

async function heatmapCard(ctx: PlayerCtx): Promise<CardBuilder> {
  const bins = await readBins(ctx.db, ctx.playerId, ctx.compSeason);
  const touches = bins.reduce((s, b) => s + b.touches, 0);
  return new CardBuilder({
    id: 'heatmap',
    title: 'Touch heatmap',
    type: 'heatmap',
    subtitle: 'Where the player received and played the ball',
    rows: bins,
    emptyReason: bins.length
      ? null
      : 'No on-the-ball locations were recorded for this player in this competition-season.',
    meta: {
      pitch: PITCH,
      grid: HEATMAP_GRID,
      comp_season: ctx.compSeason,
      total_rows: bins.length,
      shown_rows: bins.length,
      truncated: false,
      touches,
    },
  });
}

async function readBins(db: Db, playerId: number, compSeason: string) {
  return db.all<{ bx: number; by: number; touches: number }>(
    `SELECT bx, "by" AS by, touches FROM heatmap_bins WHERE player_id = ? AND comp_season = ? ORDER BY "by", bx`,
    [playerId, compSeason],
  );
}
