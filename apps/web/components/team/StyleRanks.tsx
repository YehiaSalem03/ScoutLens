import type { Card } from '@scoutlens/shared';
import { PercentileBarsVisual } from '@/components/cards/visuals';
import { glossaryEntry } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { TEAM_STAT_TERMS } from '@/lib/term-for';
import { formatStat, num, str } from './read';

/**
 * League rank on each style metric (the generic percentile bars: a full bar = first of the
 * league), plus the set-piece share the API attaches as a KPI so it is not lost in the bars.
 */

/** The glossary key behind a team rank row's label, when the glossary has one. */
export function styleTermOf(row: Record<string, unknown>): string | undefined {
  const id = str(row.metric_id);
  const key = TEAM_STAT_TERMS[id] ?? id;
  return glossaryEntry(key) ? key : undefined;
}

/** The caption under a card's rank bars: how to read a full bar in a league of this size. */
export function styleLegend(card: Card): string | null {
  const leagueSize = num(card.rows[0]?.of);
  return leagueSize === null ? null : strings.ui.percentileLegend.teamNote(leagueSize);
}

/** The one plain line under a rank row's label: what the metric means. */
export const styleNote = (row: Record<string, unknown>): string | undefined =>
  strings.teams.style[str(row.metric_id)];

export function StyleRanks({ card }: { card: Card }) {
  const sp = card.kpis.find((k) => k.id === 'set_piece_xg_share');
  const share = num(sp?.value);
  return (
    <div className="space-y-3" data-demo="team-style">
      <PercentileBarsVisual
        card={card}
        rank
        animate
        term={styleTermOf}
        note={styleNote}
        legend={styleLegend(card)}
      />
      {sp && share !== null && (
        <p data-testid="set-piece-share" className="text-sm">
          <span className="text-chalk-2">{str(sp.label)}: </span>
          <span className="font-medium tabular-nums">{formatStat(share, 'share')}</span>
          {typeof sp.hint === 'string' && (
            <span className="block text-sm text-chalk-2">{sp.hint}</span>
          )}
        </p>
      )}
    </div>
  );
}
