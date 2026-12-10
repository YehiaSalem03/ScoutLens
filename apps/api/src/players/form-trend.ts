/**
 * Form trend: rolling per-90 output across the team's matches, and the last N against the N before.
 *
 * Design position: the x axis is the team's match number, not the player's appearance count.
 * A match the player missed stays on the axis as a gap (`played: false`, value from the matches
 * that were played) because squeezing out the missing matches would make a month-long injury
 * look like consecutive form. Attackers and midfielders are read on xG + xA, defenders on
 * defensive actions (PLAN §9); goalkeepers have no per-90 form measure here. A rolling value
 * needs `formMinWindowMinutes` of play: a per-90 over one cameo is noise, not form.
 *
 * The card is `window` scope: the whole-season line is drawn, and the requested window decides
 * the recent-versus-previous comparison, which only exists when 2N matches have been played
 * (MatchWindow.previous), never a shorter "previous" standing in.
 */
import { MatchWindow, TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import type { Db } from '../data/duckdb.service';
import { flagSeries, type Flag } from '../analytics/anomalies/anomalies';
import { buildEvidencePack } from '../analytics/evidence/evidence';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, TeamMatch } from './context';

export type FormMode = 'attack' | 'defence';

/** What the player did in one match, split into the parts that add up to the form value. */
export interface MatchStat {
  minutes: number;
  parts: Record<string, number>;
}

export interface FormPoint {
  match_number: number;
  match_id: string;
  date: string;
  /** Rolling per-90 over the last `rolling` team matches ending here; NULL when under the minutes bar. */
  value: number | null;
  parts: Record<string, number | null>;
  /** Minutes the player played in this match (0 when missed). */
  minutes: number;
  played: boolean;
}

export function formModeFor(group: PositionGroupId | null): FormMode | null {
  if (group === 'CB' || group === 'FB') return 'defence';
  if (group === 'DM_CM' || group === 'AM_W' || group === 'ST') return 'attack';
  return null;
}

const NINETY = 90;

function per90Of(
  slice: readonly TeamMatch[],
  stats: ReadonlyMap<string, MatchStat>,
  minMinutes: number,
): { minutes: number; value: number | null; parts: Record<string, number | null> } {
  let minutes = 0;
  const sums: Record<string, number> = {};
  for (const m of slice) {
    const s = stats.get(m.matchId);
    if (!s) continue;
    minutes += s.minutes;
    for (const [k, v] of Object.entries(s.parts)) sums[k] = (sums[k] ?? 0) + v;
  }
  if (minutes < minMinutes || minutes <= 0) {
    return {
      minutes,
      value: null,
      parts: Object.fromEntries(Object.keys(sums).map((k) => [k, null])),
    };
  }
  const parts = Object.fromEntries(
    Object.entries(sums).map(([k, v]) => [k, (v * NINETY) / minutes]),
  );
  return { minutes, value: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

/** Rolling per-90 at every team match; the first matches use the shorter span available. */
export function rollingForm(
  matches: readonly TeamMatch[],
  stats: ReadonlyMap<string, MatchStat>,
  rolling: number = TUNABLES.player.formRollingMatches.value,
  minMinutes: number = TUNABLES.player.formMinWindowMinutes.value,
): FormPoint[] {
  return matches.map((m, i) => {
    const r = per90Of(matches.slice(Math.max(0, i - rolling + 1), i + 1), stats, minMinutes);
    const own = stats.get(m.matchId);
    return {
      match_number: m.number,
      match_id: m.matchId,
      date: m.date,
      value: r.value,
      parts: r.parts,
      minutes: own?.minutes ?? 0,
      played: own !== undefined,
    };
  });
}

/** Per-90 over a window of team matches, or NULL under the minutes bar. */
export function windowPer90(
  slice: readonly TeamMatch[],
  stats: ReadonlyMap<string, MatchStat>,
  minMinutes: number = TUNABLES.player.formMinWindowMinutes.value,
): { value: number | null; minutes: number } {
  const r = per90Of(slice, stats, minMinutes);
  return { value: r.value, minutes: r.minutes };
}

const WON = `('Won', 'Success In Play', 'Success Out')`;

/** Per-match parts for the player, from shots and events. Matches the player did not play are absent. */
async function loadStats(ctx: PlayerCtx, mode: FormMode): Promise<Map<string, MatchStat>> {
  const base = `SELECT pm.match_id::VARCHAR AS match_id, pm.minutes
                FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
                WHERE pm.player_id = ? AND m.comp_season = ? AND pm.minutes > 0`;
  const played = await ctx.db.all<{ match_id: string; minutes: number }>(base, [
    ctx.playerId,
    ctx.compSeason,
  ]);
  const stats = new Map<string, MatchStat>(
    played.map((p) => [p.match_id, { minutes: p.minutes, parts: {} }]),
  );
  const fill = (rows: { match_id: string; v: number | null }[], part: string): void => {
    for (const r of rows) {
      const s = stats.get(r.match_id);
      if (s) s.parts[part] = r.v ?? 0;
    }
    // A played match with no such action is a real zero, not a missing value.
    for (const s of stats.values()) s.parts[part] ??= 0;
  };
  const inComp = `match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)`;
  if (mode === 'attack') {
    fill(
      await ctx.db.all(
        `SELECT match_id::VARCHAR AS match_id, sum(xg) AS v FROM shots WHERE player_id = ? AND ${inComp} GROUP BY match_id`,
        [ctx.playerId, ctx.compSeason],
      ),
      'xg',
    );
    fill(
      await ctx.db.all(
        `SELECT p.match_id::VARCHAR AS match_id, sum(s.xg) AS v
         FROM shots s JOIN events p ON p.event_id = s.key_pass_id
         WHERE p.player_id = ? AND p.${inComp} GROUP BY p.match_id`,
        [ctx.playerId, ctx.compSeason],
      ),
      'xa',
    );
  } else {
    fill(
      await ctx.db.all(
        `SELECT match_id::VARCHAR AS match_id, count(*)::INTEGER AS v FROM events
         WHERE player_id = ? AND ${inComp}
           AND (type IN ('Block', 'Clearance') OR (type IN ('Duel', 'Interception') AND outcome IN ${WON}))
         GROUP BY match_id`,
        [ctx.playerId, ctx.compSeason],
      ),
      'actions',
    );
  }
  return stats;
}

async function xgModelApplied(db: Db): Promise<boolean> {
  const [m] = await db.all<{ xg_model_id: string | null }>('SELECT xg_model_id FROM meta LIMIT 1');
  return !!m?.xg_model_id && m.xg_model_id !== 'none';
}

const fmt = (v: number): string => v.toFixed(2);

export async function buildFormTrend(ctx: PlayerCtx, window?: MatchWindow): Promise<CardBuilder> {
  const mode = formModeFor(ctx.positionGroup);
  const seriesName = mode === 'defence' ? 'Defensive actions per 90' : 'xG + xA per 90';
  const base = {
    id: 'form_trend',
    title: 'Form trend',
    type: 'line' as const,
    subtitle: `Rolling ${TUNABLES.player.formRollingMatches.value}-match ${seriesName}, by team match`,
  };
  const empty = (reason: string) => {
    const c = new CardBuilder({ ...base, emptyReason: reason });
    return window ? c.applied(window) : c;
  };
  if (!mode) {
    return empty(
      ctx.positionGroup === 'GK'
        ? 'Form is not measured for goalkeepers: no per-90 output figure here describes goalkeeping.'
        : 'The player has no position group in this competition-season.',
    );
  }
  if (mode === 'attack' && !(await xgModelApplied(ctx.db))) {
    return empty(
      'The xG model has not been applied to this data build, so xG + xA form cannot be computed.',
    );
  }

  const matches = await ctx.teamMatches();
  const stats = await loadStats(ctx, mode);
  const points = rollingForm(matches, stats);
  if (!points.some((p) => p.value !== null)) {
    return empty(
      `No ${TUNABLES.player.formRollingMatches.value}-match span has ${TUNABLES.player.formMinWindowMinutes.value} minutes of play, so no rolling per-90 is shown.`,
    );
  }

  const labels = points.map((p) => `M${p.match_number}`);
  const flagged = flagSeries(
    labels,
    points.map((p) => p.value),
    {
      seriesName,
      minAbs: TUNABLES.player.formStepMinAbs.value,
    },
  );
  const card = new CardBuilder({
    ...base,
    labels,
    series: [{ name: seriesName, points: points as unknown as Record<string, unknown>[] }],
  });
  const notes: string[] = [];
  const kpis: Record<string, unknown>[] = [];

  const season = windowPer90(matches, stats);
  kpis.push({
    id: 'season_mean',
    label: 'Season',
    value: season.value,
    minutes: season.minutes,
    unit: 'per 90',
  });
  if (window) {
    const recent = windowPer90(window.select(matches), stats);
    kpis.push({
      id: 'window',
      label: window.label,
      value: recent.value,
      minutes: recent.minutes,
      unit: 'per 90',
    });
    const prev = window.previous();
    let comparison: Record<string, unknown>;
    if (prev.window) {
      const before = windowPer90(prev.window.select(matches), stats);
      kpis.push({
        id: 'previous_window',
        label: prev.window.label,
        value: before.value,
        minutes: before.minutes,
        unit: 'per 90',
      });
      const delta =
        recent.value !== null && before.value !== null ? recent.value - before.value : null;
      comparison = {
        available: delta !== null,
        reason: delta === null ? 'One of the two windows is under the minutes bar.' : null,
        delta,
      };
      if (delta === null) notes.push(String(comparison['reason']));
    } else {
      comparison = { available: false, reason: prev.reason, delta: null };
      notes.push(prev.reason);
    }
    card.meta['comparison'] = comparison;
    card.applied(window);
  }
  card.kpis = kpis;
  for (const n of notes) card.note(n);
  card.meta['comp_season'] = ctx.compSeason;
  card.meta['rolling_matches'] = TUNABLES.player.formRollingMatches.value;

  const top = flagged[0];
  if (top) {
    const idx = labels.indexOf(top.label);
    const here = points[idx];
    const before = points[idx - 1];
    const keys = Object.keys(here?.parts ?? {});
    card.meta['evidence'] = buildEvidencePack({
      flagged,
      swing: top.delta,
      contributors: keys.map((k) => ({
        name: k,
        delta: (here?.parts[k] ?? 0) - (before?.parts[k] ?? 0),
      })),
      basis: `Rolling ${TUNABLES.player.formRollingMatches.value}-match ${seriesName}`,
    });
    card.insight = describeStep(top);
  }
  return card;
}

function describeStep(f: Flag): string {
  const dir = f.delta >= 0 ? 'rose' : 'fell';
  return `Rolling form ${dir} most at ${f.label}: ${fmt(f.previous)} to ${fmt(f.value)} per 90.`;
}
