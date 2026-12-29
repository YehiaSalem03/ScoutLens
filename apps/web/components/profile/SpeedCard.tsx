'use client';

import { BALL_SPEED, type Card as CardData } from '@scoutlens/shared';
import { Fill } from '@/components/motion/Fill';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { quicknessWords } from '@/lib/charts/standing';
import { strings } from '@/lib/strings';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Speed on the ball: a bar and where it puts him, never a speed. It is not a `DataCard` so that no
 * AI summary is asked for: the one figure is already a whole sentence. A goalkeeper has no card.
 */
export function SpeedCard({ card }: { card: CardData }) {
  if (card.meta['position_group'] === 'GK') return null;
  const row = card.rows[0];
  const percentile = num(row?.['percentile']);
  const pool = num(row?.['pool_size']);
  const runs = num(row?.['runs']);
  const poolLabel = typeof row?.['pool_label'] === 'string' ? row['pool_label'] : null;
  const S = strings.profile.speed;
  const words =
    percentile !== null && pool && poolLabel
      ? S.sentence(quicknessWords(percentile, pool, poolLabel))
      : null;
  return (
    <div
      id={`card-${card.id}`}
      data-testid={`card-${card.id}`}
      data-state="ready"
      className="scroll-mt-4"
    >
      <Card title={card.title} term={BALL_SPEED.id} subtitle={S.line} id={`card-${card.id}`}>
        {words === null || percentile === null ? (
          <EmptyState>{card.empty_reason ?? strings.card.noData}</EmptyState>
        ) : (
          <div className="space-y-2">
            <div
              role="meter"
              aria-label={card.title}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percentile}
              aria-valuetext={words}
              className="h-2 max-w-xl rounded-token bg-slate-2"
            >
              <Fill animate pct={percentile} className="block h-2 rounded-token bg-magnet-blue" />
            </div>
            <p className="num text-lg text-chalk">{words}</p>
            {runs !== null && <p className="num text-sm text-chalk-2">{S.runs(runs)}</p>}
          </div>
        )}
      </Card>
    </div>
  );
}
