import type { ReplayFrame } from '@/lib/api';
import { strings } from '@/lib/strings';
import { formatClock } from './replay-model';

/** Score, clock and running xG. Before the first frame it shows 0-0 at 0:00, never a blank. */
export function Scoreboard({
  home,
  away,
  frame,
}: {
  home: string;
  away: string;
  frame: ReplayFrame | null;
}) {
  const score = frame?.score ?? { home: 0, away: 0 };
  const clock = frame ? formatClock(frame.minute, frame.second) : '0:00';
  return (
    <section
      data-testid="scoreboard"
      aria-label={strings.replay.scoreboardLabel(home, score.home, score.away, away, clock)}
      className="rounded-board border border-line bg-slate p-4"
    >
      <div className="flex items-center justify-between gap-4" aria-hidden="true">
        <p className="flex min-w-0 flex-1 items-center justify-end gap-2 text-end text-lg font-semibold leading-tight">
          {home}
          <span className="size-3 shrink-0 rounded-token bg-magnet-red" />
        </p>
        <p className="num text-3xl font-bold" data-testid="scoreline">
          {score.home} - {score.away}
        </p>
        <p className="flex min-w-0 flex-1 items-center gap-2 text-lg font-semibold leading-tight">
          <span className="size-3 shrink-0 rounded-token bg-magnet-blue" />
          {away}
        </p>
      </div>
      <p className="num mt-1 text-center text-base text-chalk-2" aria-hidden="true">
        {strings.replay.clockLabel} <span data-testid="clock">{clock}</span>
        {frame && (
          <span>
            {' '}
            ·{' '}
            {frame.xg
              ? strings.replay.xgLine(frame.xg.home, frame.xg.away)
              : strings.replay.xgUnavailable}
          </span>
        )}
      </p>
    </section>
  );
}
