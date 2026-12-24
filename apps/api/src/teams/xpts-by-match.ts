/**
 * Expected points per match, for the requested window.
 *
 * Design position: this is the one team card that responds to the window, and it says so
 * (`applied()`). The previous window has the same length or does not exist (equal-length rule:
 * "last 5 vs the 5 before", never "last 5 vs everything"); when it does not, the reason is a
 * caveat on the figures, not an insight. Whole-season per-match xPts is also scanned for steps
 * so a collapse is named whichever window is on screen; absence of the window does not hide it.
 */
import { MatchWindow, TUNABLES } from '@scoutlens/shared';
import { flagSeries } from '../analytics/anomalies/anomalies';
import { CardBuilder } from '../cards/card';
import type { TeamCtx, TeamMatchRow } from './context';

function result(m: TeamMatchRow): 'W' | 'D' | 'L' {
  return m.gf > m.ga ? 'W' : m.gf < m.ga ? 'L' : 'D';
}

function totals(matches: readonly TeamMatchRow[]) {
  const pts = matches.reduce((s, m) => s + m.pts, 0);
  const xpts = matches.reduce((s, m) => s + m.xpts, 0);
  return { pts, xpts, left: xpts - pts };
}

export async function buildXptsByMatch(
  ctx: TeamCtx,
  requested?: MatchWindow,
): Promise<CardBuilder> {
  const all = await ctx.matches();
  const base = {
    id: 'xpts_by_match',
    title: 'Expected points by match',
    type: 'table' as const,
    subtitle: 'Points won against points the chances were worth',
  };
  if (all.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The team has no matches in this competition-season.',
    });
  }
  const window = requested ?? MatchWindow.resolve('season', all.length);
  const inWindow = window.select(all);
  const rows = inWindow.map((m) => ({
    number: m.number,
    match_id: m.match_id,
    date: m.date,
    opponent: m.opponent,
    opponent_id: m.opponent_id,
    home: m.home,
    result: result(m),
    gf: m.gf,
    ga: m.ga,
    xg_for: m.xg_for,
    xg_against: m.xg_against,
    pts: m.pts,
    xpts: m.xpts,
    points_left: m.xpts - m.pts,
  }));
  const now = totals(inWindow);

  const kpis: Record<string, unknown>[] = [
    {
      id: 'window_points_left',
      label: `Points left on the table (${window.label})`,
      value: now.left,
      pts: now.pts,
      xpts: now.xpts,
      matches: inWindow.length,
    },
  ];
  const prev = window.previous();
  const caveats: string[] = [];
  if (prev.window) {
    const before = totals(prev.window.select(all));
    kpis.push({
      id: 'previous_points_left',
      label: `Points left on the table (${prev.window.label})`,
      value: before.left,
      pts: before.pts,
      xpts: before.xpts,
      matches: prev.window.size,
    });
  } else if (window.preset !== 'season') {
    caveats.push(prev.reason);
  }
  if (window.partial)
    caveats.push(
      `Only ${window.totalMatches} matches played; the window is shorter than requested.`,
    );

  const labels = all.map((m) => `#${m.number}`);
  const flags = flagSeries(
    labels,
    all.map((m) => m.xpts),
    {
      seriesName: 'xPts per match',
      minAbs: TUNABLES.teamView.matchXptsStepMinAbs.value,
    },
  );
  const dropoffs = flags.filter((f) => f.delta < 0);

  const card = new CardBuilder({
    ...base,
    labels: rows.map((r) => `#${r.number}`),
    rows,
    kpis,
    insight: `${window.label.charAt(0).toUpperCase()}${window.label.slice(1)}: ${now.pts} points from chances worth ${now.xpts.toFixed(1)}.`,
    meta: {
      columns: [
        { key: 'number', label: '#' },
        { key: 'opponent', label: 'Opponent' },
        { key: 'result', label: 'Result' },
        { key: 'pts', label: 'Pts' },
        { key: 'xpts', label: 'xPts' },
        { key: 'points_left', label: 'Left' },
      ],
      flags,
      dropoffs,
    },
    caveats,
  });
  return requested ? card.applied(window) : card;
}
