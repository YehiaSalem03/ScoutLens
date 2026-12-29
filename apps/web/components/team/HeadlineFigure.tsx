import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { HeadlineRing, HeadlineValue } from './HeadlineValue';
import { num, str } from './read';

/**
 * The tally the team page opens on: points won minus expected points ("+13.1 pts vs expected",
 * the same sign as the league table). The arrow, the sign and the sentence beside it say which
 * way it points, so the figure never relies on colour; one plain sentence gives the evidence.
 */
export function HeadlineFigure({ card }: { card: Card }) {
  const k = card.kpis[0];
  const value = num(k?.value);
  if (!k || value === null) return null;
  const direction = str(k.direction);
  const T = strings.teams.headline;
  const arrow =
    direction === 'left_on_table' ? '▼' : direction === 'ahead_of_expectation' ? '▲' : '';
  return (
    <div
      data-testid="headline-figure"
      data-demo="team-headline"
      data-demo-xpts=""
      className="relative space-y-2 border-y-2 border-line py-4"
    >
      <HeadlineRing />
      <p className="text-base text-chalk-2">{strings.teams.columns.left}</p>
      <p className="type-display num text-5xl leading-none md:text-6xl">
        {arrow && (
          <span aria-hidden="true" className="text-3xl">
            {arrow}{' '}
          </span>
        )}
        <HeadlineValue value={direction === 'in_line' ? 0 : -value || 0} />{' '}
        <span className="text-2xl font-medium">{T.unit}</span>
      </p>
      <p className="text-lg">
        {T.summary(num(k.pts) ?? 0, num(k.xpts) ?? 0, num(k.rank_xpts), num(k.of) ?? 0)}
      </p>
    </div>
  );
}
