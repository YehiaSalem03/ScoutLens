/**
 * Season-snapshot team cards read from the team_season row: points_left, hero_kpis, team_style,
 * team_pressing.
 *
 * Design position: league ranks are the 2d pipeline's, not recomputed. "Rank 1" is the best end
 * for every metric except directness, which has no better direction (a direct team is not a
 * better team), so it is shown but never toned good or bad. A rank is only as meaningful as
 * the league is big: with fewer than two teams there is no percentile and the bars say so.
 */
import { ordinal, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import { type TeamCtx, type TeamSeasonRow } from './context';

type Polarity = 'higher' | 'lower' | 'neutral';

interface StatDef {
  id: string;
  label: string;
  unit: string;
  value: (s: TeamSeasonRow) => number | null;
  rank: (s: TeamSeasonRow) => number | null;
  polarity: Polarity;
}

const STAT_DEFS: Record<string, StatDef> = {
  pts: {
    id: 'pts',
    label: 'Points',
    unit: 'points',
    value: (s) => s.pts,
    rank: (s) => s.league_rank_pts,
    polarity: 'higher',
  },
  xpts: {
    id: 'xpts',
    label: 'Expected points',
    unit: 'points',
    value: (s) => s.xpts,
    rank: (s) => s.league_rank_xpts,
    polarity: 'higher',
  },
  xg_for: {
    id: 'xg_for',
    label: 'Expected goals for',
    unit: 'xG',
    value: (s) => s.xg_for,
    rank: (s) => s.league_rank_xg_for,
    polarity: 'higher',
  },
  xg_against: {
    id: 'xg_against',
    label: 'Expected goals against',
    unit: 'xG',
    value: (s) => s.xg_against,
    rank: (s) => s.league_rank_xg_against,
    polarity: 'lower',
  },
  ppda: {
    id: 'ppda',
    label: 'Pressing (PPDA)',
    unit: 'passes per action',
    value: (s) => s.ppda,
    rank: (s) => s.league_rank_ppda,
    polarity: 'lower',
  },
  field_tilt: {
    id: 'field_tilt',
    label: 'Field tilt',
    unit: 'share',
    value: (s) => s.field_tilt,
    rank: (s) => s.league_rank_field_tilt,
    polarity: 'higher',
  },
  directness: {
    id: 'directness',
    label: 'Directness',
    unit: 'ratio',
    value: (s) => s.directness,
    rank: (s) => s.league_rank_directness,
    polarity: 'neutral',
  },
  npxg_per_shot: {
    id: 'npxg_per_shot',
    label: 'Chance quality (npxG per shot)',
    unit: 'xG',
    value: (s) => s.npxg_per_shot,
    rank: (s) => s.league_rank_npxg_per_shot,
    polarity: 'higher',
  },
  xt_for: {
    id: 'xt_for',
    label: 'Threat created (xT)',
    unit: 'xT',
    value: (s) => s.xt_for,
    rank: (s) => s.league_rank_xt_for,
    polarity: 'higher',
  },
  // Per match played, the basis of the league rank.
  high_turnovers: {
    id: 'high_turnovers',
    label: 'High turnovers',
    unit: 'per match',
    value: (s) => (s.matches > 0 ? s.high_turnovers / s.matches : null),
    rank: (s) => s.league_rank_high_turnovers,
    polarity: 'higher',
  },
  high_turnover_shots: {
    id: 'high_turnover_shots',
    label: 'High turnovers ending in a shot',
    unit: 'per match',
    value: (s) => (s.matches > 0 ? s.high_turnover_shots / s.matches : null),
    rank: (s) => s.league_rank_high_turnover_shots,
    polarity: 'higher',
  },
};

const HERO_CANDIDATES = [
  'pts',
  'xpts',
  'xg_for',
  'xg_against',
  'ppda',
  'field_tilt',
  'npxg_per_shot',
  'xt_for',
];
const STYLE_METRICS = ['field_tilt', 'directness', 'ppda', 'npxg_per_shot', 'xt_for'];
/** PPDA, the existing pressing measure, beside the two that say where and to what end. */
const PRESSING_METRICS = ['ppda', 'high_turnovers', 'high_turnover_shots'];

/** Rank 1 = best for every non-neutral stat (see the 2d schema note), so the top half is good. */
function toneOf(def: StatDef, rank: number, n: number): 'positive' | 'negative' | 'neutral' {
  if (def.polarity === 'neutral') return 'neutral';
  const middle = (n + 1) / 2;
  if (rank === middle) return 'neutral';
  return rank < middle ? 'positive' : 'negative';
}

export async function buildPointsLeft(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const n = await ctx.leagueSize();
  const base = {
    id: 'points_left',
    title: 'Points left on the table',
    type: 'kpi' as const,
    subtitle: 'Expected points minus points won, season to date',
  };
  if (s.matches === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The team has played no matches in this competition-season.',
    });
  }
  // Positive = the chances were worth more than the points collected.
  const value = s.xpts - s.pts;
  const eps = 0.05;
  const direction =
    value > eps ? 'left_on_table' : value < -eps ? 'ahead_of_expectation' : 'in_line';
  const label =
    direction === 'left_on_table'
      ? 'Points left on the table'
      : direction === 'ahead_of_expectation'
        ? 'Points above expectation'
        : 'Points in line with expectation';
  const insight =
    direction === 'in_line'
      ? `${ctx.name} won ${s.pts} points from chances worth ${s.xpts.toFixed(1)}: results match the performances.`
      : direction === 'left_on_table'
        ? `${ctx.name} won ${s.pts} points from chances worth ${s.xpts.toFixed(1)}, ${value.toFixed(1)} left on the table.`
        : `${ctx.name} won ${s.pts} points from chances worth ${s.xpts.toFixed(1)}, ${(-value).toFixed(1)} more than the chances justify.`;
  return new CardBuilder({
    ...base,
    kpis: [
      {
        id: 'points_left',
        label,
        value,
        direction,
        pts: s.pts,
        xpts: s.xpts,
        xpts_poisson: s.xpts_poisson,
        matches: s.matches,
        rank_pts: s.league_rank_pts,
        rank_xpts: s.league_rank_xpts,
        of: n,
      },
    ],
    insight,
    meta: {
      definition:
        "xPts - Pts, with xPts from the exact Poisson-binomial over each match's shot xG.",
    },
  });
}

export async function buildHeroKpis(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const n = await ctx.leagueSize();
  const base = {
    id: 'hero_kpis',
    title: 'Where the team stands out',
    type: 'kpi' as const,
    subtitle: 'Metrics with the most extreme league rank',
  };
  const middle = (n + 1) / 2;
  const ranked = HERO_CANDIDATES.flatMap((id) => {
    const def = STAT_DEFS[id]!;
    const rank = def.rank(s);
    const value = def.value(s);
    return rank === null || value === null
      ? []
      : [{ def, rank, value, extremity: Math.abs(rank - middle) }];
  });
  if (ranked.length === 0 || n < 2) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'No league rank is available for this team (a competition needs at least two ranked teams).',
    });
  }
  // Stable sort: ties keep candidate order, so the same data always picks the same three.
  const picked = [...ranked]
    .sort((a, b) => b.extremity - a.extremity)
    .slice(0, TUNABLES.teamView.heroKpiCount.value);
  const kpis = picked.map(({ def, rank, value }) => ({
    id: def.id,
    label: def.label,
    value,
    unit: def.unit,
    rank,
    of: n,
    tone: toneOf(def, rank, n),
    end: rank < middle ? 'top' : rank > middle ? 'bottom' : 'middle',
  }));
  return new CardBuilder({
    ...base,
    kpis,
    insight: `Most distinctive: ${picked.map(({ def, rank }) => `${def.label} (${ordinal(rank)} of ${n})`).join(', ')}.`,
    meta: { candidates: ranked.length },
  });
}

export async function buildTeamStyle(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const n = await ctx.leagueSize();
  const sp = await ctx.setPiece();
  const base = {
    id: 'team_style',
    title: 'Style of play',
    type: 'percentile_bars' as const,
    subtitle: 'League rank on each style metric (full bar = first of the league)',
  };
  const rows = rankRows(STYLE_METRICS, s, n);
  if (rows.every((r) => r.percentile === null)) {
    return new CardBuilder({
      ...base,
      emptyReason:
        n < 2
          ? 'A style rank needs at least two teams in the competition-season.'
          : 'No style metric has a league rank for this team.',
    });
  }
  const card = new CardBuilder({
    ...base,
    rows,
    kpis:
      sp.total_xg > 0
        ? [
            {
              id: 'set_piece_xg_share',
              label: 'Set-piece share of non-penalty xG',
              value: sp.set_piece_xg / sp.total_xg,
              // The two figures behind the share, so the set-piece action can cite them as evidence.
              set_piece_xg: sp.set_piece_xg,
              total_xg: sp.total_xg,
              unit: 'share',
              hint: `Counts the whole possession, from anywhere on the pitch, when it is labelled ${TUNABLES.teamView.setPiecePlayPatterns.value.join(' or ')}. The Set pieces card counts only shots soon after the restart.`,
            },
          ]
        : [],
    insight: styleInsight(rows),
  });
  if (rows.some((r) => r.neutral))
    card.note(
      'Directness has no better direction: its bar ranks from highest, it is not a quality score.',
    );
  const missing = rows.filter((r) => r.percentile === null).map((r) => r.label);
  if (missing.length) card.note(`No league rank for: ${missing.join(', ')}.`);
  return card;
}

/** One bar per metric: its value and league rank, the bar full at first of the league. */
function rankRows(ids: readonly string[], s: TeamSeasonRow, n: number) {
  return ids.map((id) => {
    const def = STAT_DEFS[id]!;
    const rank = def.rank(s);
    const value = def.value(s);
    const available = rank !== null && value !== null;
    return {
      metric_id: id,
      label: def.label,
      value,
      unit: def.unit,
      rank,
      of: n,
      // Rank 1 fills the bar. Neutral stats are ranked from highest, which is not "better".
      percentile: available && n > 1 ? (100 * (n - rank)) / (n - 1) : null,
      neutral: def.polarity === 'neutral',
      display: available ? `${value.toFixed(2)} (${ordinal(rank)} of ${n})` : 'Not available',
    };
  });
}

export async function buildTeamPressing(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const n = await ctx.leagueSize();
  const metres = TUNABLES.team.highTurnoverMetres.value;
  const base = {
    id: 'team_pressing',
    title: 'Pressing',
    type: 'percentile_bars' as const,
    subtitle: `PPDA beside the ball won within ${metres} m of the opponent's goal (league rank; full bar = first)`,
  };
  if (s.matches === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The team has played no matches in this competition-season.',
    });
  }
  const rows = rankRows(PRESSING_METRICS, s, n);
  if (rows.every((r) => r.percentile === null)) {
    return new CardBuilder({
      ...base,
      emptyReason:
        n < 2
          ? 'A pressing rank needs at least two teams in the competition-season.'
          : 'No pressing metric has a league rank for this team.',
    });
  }
  const perMatch = s.high_turnovers / s.matches;
  const share = s.high_turnovers > 0 ? s.high_turnover_shots / s.high_turnovers : null;
  const rank = s.league_rank_high_turnovers;
  const where = rank === null ? '' : ` (${ordinal(rank)} of ${n})`;
  const insight =
    share === null
      ? `${ctx.name} never won the ball within ${metres} m of goal in open play.`
      : `${ctx.name} won the ball within ${metres} m of goal ${perMatch.toFixed(1)} times a match${where}, and ${Math.round(100 * share)}% of those possessions ended in a shot.`;
  const card = new CardBuilder({
    ...base,
    rows,
    kpis:
      share === null
        ? []
        : [
            {
              id: 'high_turnover_shot_share',
              label: 'High turnovers ending in a shot',
              value: share,
              high_turnovers: s.high_turnovers,
              high_turnover_shots: s.high_turnover_shots,
              unit: 'share',
            },
          ],
    insight,
    meta: {
      definition: `A high turnover is an open-play possession (StatsBomb's Regular Play or From Counter) that starts ${metres} m or less from the opponent's goal.`,
    },
  });
  const missing = rows.filter((r) => r.percentile === null).map((r) => r.label);
  if (missing.length) card.note(`No league rank for: ${missing.join(', ')}.`);
  return card;
}

function styleInsight(
  rows: { label: string; rank: number | null; of: number; neutral: boolean }[],
): string {
  const ranked = rows.filter((r) => r.rank !== null && !r.neutral && r.of > 1);
  if (ranked.length === 0) return '';
  const middle = (ranked[0]!.of + 1) / 2;
  const top = [...ranked].sort(
    (a, b) => Math.abs(b.rank! - middle) - Math.abs(a.rank! - middle),
  )[0]!;
  return `Clearest trait: ${top.label}, ${ordinal(top.rank!)} of ${top.of}.`;
}
