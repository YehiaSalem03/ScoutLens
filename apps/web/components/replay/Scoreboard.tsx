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
      className="rounded-lg border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-4" aria-hidden="true">
        <p className="min-w-0 flex-1 truncate text-right text-lg font-semibold">{home}</p>
        <p className="text-3xl font-bold tabular-nums" data-testid="scoreline">
          {score.home} - {score.away}
        </p>
        <p className="min-w-0 flex-1 truncate text-lg font-semibold">{away}</p>
      </div>
      <p className="mt-1 text-center text-sm text-ink-muted tabular-nums" aria-hidden="true">
        <span data-testid="clock">{clock}</span>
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
