/**
 * Profile panels: one card per group of metrics added after the core set (MetricDef.panel), in the
 * same row shape as the key-metrics table so the web draws them with the same bars.
 *
 * Design position: a panel metric never enters the highlights, the radar or the comparison, so this
 * card is where it is seen. Rows are only the metrics ranked for the player's position group: a
 * metric outside the group has no percentile to draw, and showing it bare would read as a gap.
 */
import {
  metricById,
  panelMetricIds,
  TUNABLES,
  type MetricPanel,
  type PositionGroupId,
} from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx, PlayerMetricRow } from './context';
import { estimateNote, metricTableRow, type MetricTableRow } from './key-metrics-table';
import { widerPoolNote } from './rating-card';

interface PanelCopy {
  title: string;
  subtitle: string;
  /**
   * Rows in display order, when the panel shows core metrics beside its own (raw next to adjusted).
   * Defaults to the panel's catalog metrics.
   */
  metricIds?: readonly string[];
  /** One sentence from the season totals, or '' when there is nothing to say. */
  insight(byId: ReadonlyMap<string, PlayerMetricRow>): string;
}

const count = (byId: ReadonlyMap<string, PlayerMetricRow>, id: string): number =>
  Math.round(byId.get(id)?.total ?? 0);

const PANELS: Record<MetricPanel, PanelCopy> = {
  aerials: {
    title: 'Aerial duels',
    subtitle:
      'Headers contested against an opponent, whole competition-season; percentile is within the position group',
    insight(byId) {
      const won = count(byId, 'aerials_won');
      const contested = won + count(byId, 'aerials_lost');
      if (contested === 0) return 'No aerial duels recorded this season.';
      const pct = (100 * won) / contested;
      return `Won ${won} of ${contested} aerial duels (${pct.toFixed(1)}%).`;
    },
  },
  possession_adjusted: {
    title: 'Defending, adjusted for possession',
    subtitle:
      'Raw counts beside the same counts scaled for how much of the ball the team had while the player was on the pitch',
    metricIds: [
      'tackles_won',
      'tackles_won_padj',
      'interceptions',
      'interceptions_padj',
      'possession_share',
    ],
    insight(byId) {
      const share = byId.get('possession_share')?.total;
      if (share == null) return '';
      // The adjusted count is the raw count times the player's factor, so their ratio is the factor.
      const factor = [
        ['tackles_won', 'tackles_won_padj'],
        ['interceptions', 'interceptions_padj'],
      ]
        .map(([raw, adj]) => ({ raw: byId.get(raw!)?.total, adj: byId.get(adj!)?.total }))
        .find((r) => r.raw != null && r.raw > 0 && r.adj != null);
      const lead = `The team had ${share.toFixed(1)}% of the passes while the player was on the pitch`;
      if (!factor) return `${lead}.`;
      const f = (factor.adj as number) / (factor.raw as number);
      const way = f >= 1 ? 'up' : 'down';
      return `${lead}, so tackles and interceptions are scaled ${way} by ${f.toFixed(2)}x.`;
    },
  },
  chance_creation: {
    title: 'Chance creation',
    subtitle:
      'The last pass and assist figures beside the wider ones: the two actions before each shot, and every move the player was part of',
    metricIds: ['key_passes', 'sca', 'assists', 'gca', 'xa', 'xg_chain', 'xg_buildup'],
    insight(byId) {
      const sca = count(byId, 'sca');
      const gca = count(byId, 'gca');
      const created = `${sca} shot-creating action${sca === 1 ? '' : 's'}, ${gca} of them before a goal`;
      const chain = byId.get('xg_chain')?.total;
      const buildup = byId.get('xg_buildup')?.total;
      if (chain == null || buildup == null) return `${created}.`;
      return `${created}. Part of moves worth ${chain.toFixed(1)} xG, ${buildup.toFixed(1)} of it from possessions where the player did more than carry, shoot or make the key pass.`;
    },
  },
  pressing: {
    title: 'Pressing',
    subtitle:
      'All pressures beside the counterpresses: pressures within 5 seconds of the team losing the ball',
    metricIds: ['pressures', 'counterpressures', 'counterpress_pct'],
    insight(byId) {
      const pressures = count(byId, 'pressures');
      if (pressures === 0) return 'No pressures recorded this season.';
      const counter = count(byId, 'counterpressures');
      const pct = (100 * counter) / pressures;
      return `${counter} of ${pressures} pressures (${pct.toFixed(1)}%) came within 5 seconds of the team losing the ball.`;
    },
  },
  crossing: {
    title: 'Crosses and entry passes',
    subtitle:
      'Open play only: corners, free kicks and throw-ins are left out; percentile is within the position group',
    insight(byId) {
      const box = count(byId, 'passes_into_box');
      const entries = `${box} completed pass${box === 1 ? '' : 'es'} into the penalty area and ${count(byId, 'passes_into_final_third')} into the final third.`;
      const crosses = count(byId, 'crosses');
      if (crosses === 0) return entries;
      // The completed count is not published, so it is rebuilt from the rate.
      const pct = byId.get('cross_accuracy_pct')?.total ?? 0;
      const completed = Math.round((pct * crosses) / 100);
      return `Completed ${completed} of ${crosses} open-play cross${crosses === 1 ? '' : 'es'} (${pct.toFixed(1)}%). ${entries}`;
    },
  },
};

export function panelTitle(panel: MetricPanel): string {
  return PANELS[panel].title;
}

/** Each position group as the plural a sentence uses. */
const GROUP_PLURALS: Record<PositionGroupId, string> = {
  GK: 'goalkeepers',
  CB: 'centre-backs',
  FB: 'full-backs',
  DM_CM: 'midfielders',
  AM_W: 'attacking midfielders and wingers',
  ST: 'strikers',
};

/** The card for one panel. `id` is the panel id, so the web can place it like any other card. */
export async function buildMetricPanel(panel: MetricPanel, ctx: PlayerCtx): Promise<CardBuilder> {
  const copy = PANELS[panel];
  const base = { id: panel, title: copy.title, type: 'table' as const, subtitle: copy.subtitle };
  if (!ctx.positionGroup) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The player has no position group in this competition-season.',
    });
  }
  const group = ctx.positionGroup;
  const ids = (copy.metricIds ?? panelMetricIds(panel)).filter((id) =>
    metricById(id)?.groups.includes(group),
  );
  if (ids.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: `These metrics are not ranked for ${GROUP_PLURALS[group]}.`,
    });
  }
  const byId = new Map((await ctx.metrics()).map((r) => [r.metric_id, r]));
  const estimated = new Map((await ctx.estimates()).map((r) => [r.metric_id, r]));
  const rows = ids.flatMap((id): MetricTableRow[] => {
    const row = metricTableRow(id, byId.get(id), estimated.get(id), ctx.minutes);
    return row ? [row] : [];
  });
  if (rows.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'No figures were computed for this player in this competition-season.',
    });
  }
  const card = new CardBuilder({
    ...base,
    rows,
    insight: copy.insight(byId),
    meta: {
      position_group: group,
      comp_season: ctx.compSeason,
      minutes: Math.round(ctx.minutes),
      panel,
    },
  });
  card.note(await widerPoolNote(ctx));
  const note = estimateNote(rows, ctx);
  if (note) {
    card.note(note);
  } else if (rows.every((r) => r.percentile === null)) {
    card.note(
      `Percentiles are not published: the player is under the minutes bar, or the position group has fewer than ${TUNABLES.metrics.minPoolSize.value} qualifying players.`,
    );
  }
  return card;
}
