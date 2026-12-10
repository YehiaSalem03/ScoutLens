import type { Card } from '@scoutlens/shared';
import type { Tone } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { strings } from '@/lib/strings';
import { num, signed, str } from './read';

/**
 * The one number the team page opens with: points won minus expected points ("+13.1 pts vs
 * expected", the same sign as the league table). The arrow, the sign and the sentence beside it
 * say which way it points, so the colour is decoration, not the message. Its window is stated:
 * the whole season to date, however many matches that is.
 */
export function HeadlineFigure({ card }: { card: Card }) {
  const k = card.kpis[0];
  const value = num(k?.value);
  if (!k || value === null) return null;
  const direction = str(k.direction);
  const T = strings.teams.headline;
  const sentence =
    direction === 'left_on_table'
      ? T.leftOnTable(value)
      : direction === 'ahead_of_expectation'
        ? T.ahead(-value)
        : T.inLine;
  const tone: Tone =
    direction === 'left_on_table'
      ? 'negative'
      : direction === 'ahead_of_expectation'
        ? 'positive'
        : 'neutral';
  const rank = T.rank(num(k.rank_xpts), num(k.of) ?? 0);
  const arrow =
    direction === 'left_on_table' ? '▼' : direction === 'ahead_of_expectation' ? '▲' : '';
  return (
    <dl data-testid="headline-figure">
      <Stat
        size="hero"
        label={strings.teams.columns.left}
        tone={tone}
        value={
          <>
            {arrow && <span aria-hidden="true">{arrow} </span>}
            {signed(direction === 'in_line' ? 0 : -value)}{' '}
            <span className="text-xl font-medium">{T.unit}</span>
          </>
        }
        hint={
          <>
            <span className="block text-base font-medium text-ink">{sentence}</span>
            <span className="block">{T.season(num(k.matches) ?? 0)}</span>
            <span className="block text-sm">
              {T.detail(num(k.pts) ?? 0, num(k.xpts) ?? 0, num(k.matches) ?? 0)}
            </span>
            {rank && <span className="block">{rank}</span>}
          </>
        }
      />
    </dl>
  );
}
