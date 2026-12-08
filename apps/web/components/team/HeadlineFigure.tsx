import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { num, str } from './read';

/**
 * The one number the team page opens with: points left on the table (xPts minus points won).
 * The words say which way it points ("left on the table" vs "above expectation"), so the colour
 * is decoration, not the message.
 */
export function HeadlineFigure({ card }: { card: Card }) {
  const k = card.kpis[0];
  const value = num(k?.value);
  if (!k || value === null) return null;
  const direction = str(k.direction);
  const T = strings.teams.headline;
  const sentence = direction === 'left_on_table' ? T.leftOnTable(value) : direction === 'ahead_of_expectation' ? T.ahead(-value) : T.inLine;
  const tone = direction === 'left_on_table' ? 'text-warning' : direction === 'ahead_of_expectation' ? 'text-positive' : 'text-ink';
  const rank = T.rank(num(k.rank_xpts), num(k.of) ?? 0);
  return (
    <div data-testid="headline-figure" className="space-y-1">
      <p className={`text-4xl font-semibold tabular-nums ${tone}`}>{sentence}</p>
      <p className="text-sm text-ink-muted">{T.detail(num(k.pts) ?? 0, num(k.xpts) ?? 0, num(k.matches) ?? 0)}</p>
      {rank && <p className="text-xs text-ink-muted">{rank}</p>}
    </div>
  );
}
