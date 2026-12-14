import type { Card } from '@scoutlens/shared';
import { PercentileBarsVisual } from '@/components/cards/visuals';
import { glossaryEntry } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { formatStat, num, str } from './read';

/**
 * League rank on each style metric (the generic percentile bars: a full bar = first of the
 * league), plus the set-piece share the API attaches as a KPI so it is not lost in the bars.
 */
/** Glossary key of a style metric, when the glossary explains it. */
const STYLE_TERM: Record<string, string> = { xt_for: 'xt', npxg_per_shot: 'npxg' };

export function StyleRanks({ card }: { card: Card }) {
  const sp = card.kpis.find((k) => k.id === 'set_piece_xg_share');
  const share = num(sp?.value);
  const leagueSize = num(card.rows[0]?.of);
  const termOf = (row: Record<string, unknown>) => {
    const id = str(row.metric_id);
    const key = STYLE_TERM[id] ?? id;
    return glossaryEntry(key) ? key : undefined;
  };
  return (
    <div className="space-y-3">
      <PercentileBarsVisual
        card={card}
        rank
        term={termOf}
        note={(row) => strings.teams.style[str(row.metric_id)]}
        legend={leagueSize === null ? null : strings.ui.percentileLegend.teamNote(leagueSize)}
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
