import type { Card } from '@scoutlens/shared';
import type { Tone } from '@/components/ui/Badge';
import { Stat, StatGrid } from '@/components/ui/Stat';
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
  const tone: Tone = direction === 'left_on_table' ? 'negative' : direction === 'ahead_of_expectation' ? 'positive' : 'neutral';
  const rank = T.rank(num(k.rank_xpts), num(k.of) ?? 0);
  const arrow = direction === 'left_on_table' ? '▼' : direction === 'ahead_of_expectation' ? '▲' : '';
  return (
    <StatGrid testId="headline-figure" className="grid-cols-1 sm:grid-cols-1">
      <Stat
        size="lg"
        label={T.season(num(k.matches) ?? 0)}
        tone={tone}
        value={
          <>
            {arrow && <span aria-hidden="true">{arrow} </span>}
            {sentence}
          </>
        }
        hint={
          <>
            <span className="block text-sm">{T.detail(num(k.pts) ?? 0, num(k.xpts) ?? 0, num(k.matches) ?? 0)}</span>
            {rank && <span className="block">{rank}</span>}
          </>
        }
      />
    </StatGrid>
  );
}
