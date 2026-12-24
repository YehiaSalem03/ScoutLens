/**
 * The figures behind the report's table and summary: one row per chosen metric with its percentile,
 * its 80% range and how far it can be trusted.
 *
 * Design position: the report reads the estimates itself, because a player of 300 to 899 minutes
 * has a season row (totals, no per-90) beside the estimate, and the estimate is what can be ranked.
 * Which metrics have a range is whatever `player_season_shrunk` holds, so a new prior shows up here
 * with no code change. An absent figure is null, never 0.
 */
import { metricById, TUNABLES, type Card, type PositionGroupId } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { Db } from '../data/duckdb.service';
import { reliableOf } from './key-metrics-table';
import { REPORT_METRIC_IDS, REPORT_PHRASES, type ReportTheme } from './report.catalog';

/** `ranked`: published percentiles. `estimated`: shrunk ones only. `totals`: no percentiles at all. */
export type ReportMode = 'ranked' | 'estimated' | 'totals';

export interface ReportMetricRow {
  metric_id: string;
  label: string;
  family: ReportTheme;
  unit: string;
  kind: 'per90' | 'rate';
  percentile: number | null;
  percentile_lo: number | null;
  percentile_hi: number | null;
  /** True when the percentile and the figure are the shrunk estimate, not the published one. */
  estimated: boolean;
  per90: number | null;
  total: number | null;
  /** The unadjusted per-90 beside a possession-adjusted one. */
  raw_per90: number | null;
  /** Attempts behind a rate, or shots faced behind goals prevented. */
  sample: number | null;
  sample_label: string | null;
  noisy: boolean;
}

/** A card row plus what only the summary needs: null when reliability was not measured. */
export type ReportRow = ReportMetricRow & { reliable: boolean | null };

/** Figures for the goals warning; np_goals is not a table row. */
export interface GoalsCheck {
  percentile: number | null;
  percentile_hi: number | null;
  goals: number | null;
  npxg: number | null;
}

/** Both sides of goals prevented: goals conceded, and what the shots on target were worth. */
export interface ShotsFaced {
  goals: number;
  xgot: number;
}

export interface ReportMetrics {
  mode: ReportMode;
  rows: ReportRow[];
  pool_size: number;
  goals: GoalsCheck;
  facts: { np_goals: number | null; assists: number | null };
  /** Null for an outfield player, or a goalkeeper with no such shots. */
  faced: ShotsFaced | null;
}

/** One metric of the player as stored: the season row, the estimate and the reliability, joined. */
export interface MetricStat {
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
  pool_size: number | null;
  r_half: number | null;
  minutes_to_reliable: number | null;
  shrunk: number | null;
  pct: number | null;
  pct_lo: number | null;
  pct_hi: number | null;
}

const PADJ_RAW: Readonly<Record<string, string>> = {
  tackles_won_padj: 'tackles_won',
  interceptions_padj: 'interceptions',
};

/** Rates whose attempts are summed from the per-match counts. */
const ATTEMPTS: Readonly<Record<string, { id: string; one: string; many: string }>> = {
  pass_completion_pct: { id: 'passes_attempted', one: 'pass', many: 'passes' },
  pass_completion_under_pressure_pct: {
    id: 'passes_attempted_under_pressure',
    one: 'pass under pressure',
    many: 'passes under pressure',
  },
  aerial_win_pct: { id: 'aerial_duels', one: 'aerial duel', many: 'aerial duels' },
};

const FACED = { one: 'shot on target faced', many: 'shots on target faced' };

export function reportMode(minutes: number): ReportMode {
  if (minutes >= TUNABLES.metrics.minMinutesLeague.value) return 'ranked';
  return minutes >= TUNABLES.shrinkage.minMinutes.value ? 'estimated' : 'totals';
}

/** `samples` holds attempts by support metric id, and shots faced under `gk_goals_prevented`. */
export function buildReportMetrics(
  group: PositionGroupId | null,
  minutes: number,
  stats: readonly MetricStat[],
  samples: ReadonlyMap<string, number>,
  faced: ShotsFaced | null = null,
): ReportMetrics {
  const mode = reportMode(minutes);
  const byId = new Map(stats.map((s) => [s.metric_id, s]));
  const ids = group ? REPORT_METRIC_IDS[group] : [];
  const rows = ids.flatMap((id): ReportRow[] => {
    const def = metricById(id);
    const theme = REPORT_PHRASES[id]?.theme;
    const s = byId.get(id);
    if (!def || !theme || !s) return [];
    const published = mode === 'totals' ? null : s.percentile;
    const percentile = published ?? (mode === 'totals' ? null : s.pct);
    const estimated = published === null && percentile !== null;
    const rate = def.kind === 'rate';
    const reliable = reliableOf(s, minutes);
    const sampleId = id === 'gk_goals_prevented' ? id : ATTEMPTS[id]?.id;
    const sample = sampleId ? (samples.get(sampleId) ?? null) : null;
    const words = id === 'gk_goals_prevented' ? FACED : ATTEMPTS[id];
    const rawId = PADJ_RAW[id];
    return [
      {
        metric_id: id,
        label: def.label,
        family: theme,
        unit: def.unit,
        kind: def.kind,
        percentile,
        percentile_lo: percentile === null ? null : s.pct_lo,
        percentile_hi: percentile === null ? null : s.pct_hi,
        estimated,
        // An estimate takes the place of the figure it ranks: per90 for a count, total for a rate.
        per90: rate ? null : estimated ? s.shrunk : s.per90,
        total: rate && estimated ? s.shrunk : s.total,
        raw_per90: rawId ? (byId.get(rawId)?.per90 ?? null) : null,
        sample,
        sample_label: sample === null || !words ? null : sample === 1 ? words.one : words.many,
        noisy: reliable === false,
        reliable,
      },
    ];
  });

  const total = (id: string): number | null => byId.get(id)?.total ?? null;
  const goals = byId.get('np_goals');
  return {
    mode,
    rows,
    pool_size: Math.max(0, ...ids.map((id) => byId.get(id)?.pool_size ?? 0)),
    goals: {
      percentile: goals?.percentile ?? null,
      percentile_hi: goals?.pct_hi ?? null,
      goals: total('np_goals'),
      npxg: total('npxg'),
    },
    facts:
      group === 'GK'
        ? { np_goals: null, assists: null }
        : { np_goals: total('np_goals'), assists: total('assists') },
    faced,
  };
}

export async function readReportMetrics(
  db: Db,
  playerId: number,
  compSeason: string,
  group: PositionGroupId | null,
  minutes: number,
): Promise<ReportMetrics> {
  // A full join, so a metric with only one of the two rows still shows.
  const stats = await db.all<MetricStat>(
    `WITH m AS (SELECT * FROM player_season_metric WHERE player_id = ? AND comp_season = ?),
          s AS (SELECT * FROM player_season_shrunk WHERE player_id = ? AND comp_season = ?)
     SELECT coalesce(m.metric_id, s.metric_id) AS metric_id, m.total, m.per90, m.percentile,
            m.pool_size::INTEGER AS pool_size, r.r_half, r.minutes_to_reliable,
            s.shrunk, s.pct, s.pct_lo, s.pct_hi
     FROM m FULL JOIN s ON s.metric_id = m.metric_id
     LEFT JOIN metric_reliability r
       ON r.comp_season = ? AND r.metric_id = coalesce(m.metric_id, s.metric_id)`,
    [playerId, compSeason, playerId, compSeason, compSeason],
  );
  const support = Object.values(ATTEMPTS).map((a) => `'${a.id}'`);
  const attempts = await db.all<{ metric_id: string; n: number }>(
    `SELECT metric_id, sum(total)::INTEGER AS n FROM player_match_metric
     WHERE player_id = ? AND comp_season = ? AND metric_id IN (${support.join(', ')})
     GROUP BY metric_id`,
    [playerId, compSeason],
  );
  const samples = new Map(attempts.map((a) => [a.metric_id, a.n]));
  let faced: ShotsFaced | null = null;
  if (group === 'GK') {
    // The same shots the pipeline sums goals prevented over.
    const [sums] = await db.all<{ n: number } & ShotsFaced>(
      `SELECT count(*)::INTEGER AS n, (count(*) FILTER (WHERE is_goal))::INTEGER AS goals,
              sum(xgot) AS xgot
       FROM shots
       WHERE gk_id = ? AND NOT is_penalty AND xgot IS NOT NULL
         AND match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)`,
      [playerId, compSeason],
    );
    samples.set('gk_goals_prevented', sums?.n ?? 0);
    if (sums && sums.n > 0) faced = { goals: sums.goals, xgot: sums.xgot };
  }
  return buildReportMetrics(group, minutes, stats, samples, faced);
}

export function reportMetricsCard(
  data: ReportMetrics,
  group: PositionGroupId | null,
  compSeason: string,
  minutes: number,
): Card {
  return new CardBuilder({
    id: 'report_metrics',
    title: 'Against the position group',
    type: 'percentile_bars',
    subtitle: 'Whole competition-season; percentile is within the position group',
    rows: data.rows.map(({ reliable: _reliable, ...row }) => row),
    emptyReason: data.rows.length
      ? null
      : group
        ? 'No figures were computed for this player in this competition-season.'
        : 'The player has no position group in this competition-season.',
    meta: {
      position_group: group,
      comp_season: compSeason,
      minutes: Math.round(minutes),
      pool_size: data.pool_size,
      mode: data.mode,
    },
  }).toCard();
}
