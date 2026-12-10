import type { Card } from '@scoutlens/shared';
import { PercentileBarsVisual } from '@/components/cards/visuals';
import { formatStat, num, str } from './read';

/**
 * League rank on each style metric (the generic percentile bars: a full bar = first of the
 * league), plus the set-piece share the API attaches as a KPI so it is not lost in the bars.
 */
export function StyleRanks({ card }: { card: Card }) {
  const sp = card.kpis.find((k) => k.id === 'set_piece_xg_share');
  const share = num(sp?.value);
  return (
    <div className="space-y-3">
      <PercentileBarsVisual card={card} />
      {sp && share !== null && (
        <p data-testid="set-piece-share" className="text-sm">
          <span className="text-ink-muted">{str(sp.label)}: </span>
          <span className="font-medium tabular-nums">{formatStat(share, 'share')}</span>
          {typeof sp.hint === 'string' && (
            <span className="block text-xs text-ink-muted">{sp.hint}</span>
          )}
        </p>
      )}
    </div>
  );
}
