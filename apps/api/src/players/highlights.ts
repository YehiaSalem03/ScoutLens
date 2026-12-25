/**
 * Highlights: which metrics make a player stand out, by direction.
 *
 * Design position: percentiles in `player_season_metric` are already direction-adjusted (high =
 * good, 2c), so "good" and "bad" need no per-metric branching here. What polarity decides is
 * eligibility: a `neutral` metric (clearances, goalkeeper actions) is never praised or blamed,
 * because its volume does not say which way is better. Cut-offs come from `TUNABLES.player`.
 */
import {
  METRICS_CATALOG,
  ordinal,
  TUNABLES,
  type MetricPolarity,
  type PositionGroupId,
} from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';
import { widerPoolNote } from './rating-card';

export interface HighlightRow {
  metric_id: string;
  label: string;
  unit: string;
  kind: 'per90' | 'rate';
  polarity: MetricPolarity;
  /** `strength` when the player is in the top of the group, `weakness` when in the bottom. */
  direction: 'strength' | 'weakness';
  percentile: number;
  per90: number | null;
  total: number | null;
  /** Card to open for the evidence behind the row. */
  evidence_card: 'key_metrics_table';
}

export interface HighlightSelection {
  strengths: HighlightRow[];
  weaknesses: HighlightRow[];
  /** Metrics that had a percentile and a direction, i.e. were candidates. */
  considered: number;
}

export function selectHighlights(
  group: PositionGroupId,
  rows: readonly PlayerMetricRow[],
): HighlightSelection {
  const P = TUNABLES.player;
  const byId = new Map(rows.map((r) => [r.metric_id, r]));
  const candidates: HighlightRow[] = [];
  for (const def of METRICS_CATALOG) {
    // Panel metrics have their own card; keeping them out leaves the core highlights as they were.
    if (def.polarity === 'neutral' || def.panel !== null || !def.groups.includes(group)) continue;
    const r = byId.get(def.id);
    if (!r || r.percentile === null) continue;
    candidates.push({
      metric_id: def.id,
      label: def.label,
      unit: def.unit,
      kind: def.kind,
      polarity: def.polarity,
      direction: r.percentile >= P.highlightStrengthPercentile.value ? 'strength' : 'weakness',
      percentile: r.percentile,
      per90: r.per90,
      total: r.total,
      evidence_card: 'key_metrics_table',
    });
  }
  const count = P.highlightCount.value;
  // Ties break on catalog order (stable sort), so the same data always gives the same card.
  const strengths = candidates
    .filter((c) => c.percentile >= P.highlightStrengthPercentile.value)
    .sort((a, b) => b.percentile - a.percentile)
    .slice(0, count);
  const weaknesses = candidates
    .filter((c) => c.percentile <= P.highlightWeaknessPercentile.value)
    .map((c) => ({ ...c, direction: 'weakness' as const }))
    .sort((a, b) => a.percentile - b.percentile)
    .slice(0, count);
  return { strengths, weaknesses, considered: candidates.length };
}

export async function buildHighlights(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'highlights',
    title: 'Highlights',
    type: 'kpi' as const,
    subtitle: 'Where the player stands out against their position group',
  };
  if (!ctx.positionGroup) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'The player has no position group in this competition-season, so there is no group to rank against.',
    });
  }
  const rows = await ctx.metrics();
  const picked = selectHighlights(ctx.positionGroup, rows);
  if (picked.considered === 0) {
    const pool = Math.max(0, ...rows.map((r) => r.pool_size));
    return new CardBuilder({
      ...base,
      emptyReason: `No percentiles are published for this player: the ${ctx.positionGroup} pool has ${pool} qualifying players and a rank needs at least ${TUNABLES.metrics.minPoolSize.value}, or the player is under the minutes bar.`,
    });
  }
  const kpis = [...picked.strengths, ...picked.weaknesses];
  if (kpis.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: `No metric is in the top ${100 - TUNABLES.player.highlightStrengthPercentile.value}% or bottom ${TUNABLES.player.highlightWeaknessPercentile.value}% of the ${ctx.positionGroup} group: the profile is balanced.`,
    });
  }
  const card = new CardBuilder({
    ...base,
    kpis: kpis as unknown as Record<string, unknown>[],
    insight: describe(picked),
    meta: {
      position_group: ctx.positionGroup,
      comp_season: ctx.compSeason,
      considered: picked.considered,
    },
  });
  return card.note(await widerPoolNote(ctx));
}

function describe(p: HighlightSelection): string {
  const part = (label: string, rows: HighlightRow[]) =>
    rows.length
      ? `${label}: ${rows.map((r) => `${r.label} (${ordinal(Math.round(r.percentile))} percentile)`).join(', ')}.`
      : '';
  return [part('Strongest', p.strengths), part('Weakest', p.weaknesses)].filter(Boolean).join(' ');
}
