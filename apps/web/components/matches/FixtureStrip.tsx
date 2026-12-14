import Link from 'next/link';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { formatDay, formatDayYear, winnerOf } from './match-groups';

const T = strings.matches;

/** A score as a magnet-style disc: home red, away blue, the same sides the replay draws. */
function ScoreDisc({ score, side }: { score: number | null; side: 'home' | 'away' }) {
  const tone = side === 'home' ? 'bg-magnet-red' : 'bg-magnet-blue';
  return (
    <span
      className={`num inline-flex size-10 shrink-0 items-center justify-center rounded-token text-lg font-bold text-magnet-ink shadow-magnet ${score === null ? 'bg-slate-2 text-chalk-2 shadow-none' : tone}`}
    >
      {score ?? '–'}
    </span>
  );
}

/**
 * One fixture as a strip: the day, the two teams and the score as two magnets, the winner's team
 * name set heavier. The whole strip is the link to the replay, named with the result so a list of
 * links reads as a list of matches.
 */
export function FixtureStrip({ match, late = false }: { match: MatchSummary; late?: boolean }) {
  // A game played well outside its gameweek's dates shows its real date in full, year included.
  const day = late ? formatDayYear(match.match_date) : formatDay(match.match_date);
  const winner = winnerOf(match);
  const scored = match.home_score !== null && match.away_score !== null;
  return (
    <li data-testid="match-row">
      <Link
        href={`/matches/${match.match_id}/replay?comp=${encodeURIComponent(match.comp_season)}`}
        className="group flex flex-col gap-2 rounded-board border border-line bg-slate px-4 py-3 transition-colors duration-(--dur-1) hover:bg-slate-2 sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="sr-only">
          {T.stripLabel(match.home.name, match.home_score, match.away_score, match.away.name, day)}
        </span>
        <span aria-hidden="true" className="w-28 shrink-0 text-sm text-chalk-2">
          {day}
        </span>
        <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className={`min-w-0 flex-1 text-end text-base leading-tight ${winner === 'home' ? 'font-semibold text-chalk' : 'text-chalk'}`}
          >
            {match.home.name}
          </span>
          {scored ? (
            <span className="flex items-center gap-1.5">
              <ScoreDisc score={match.home_score} side="home" />
              <ScoreDisc score={match.away_score} side="away" />
            </span>
          ) : (
            <span className="w-20 shrink-0 text-center text-base text-chalk-2">{T.versus}</span>
          )}
          <span
            className={`min-w-0 flex-1 text-base leading-tight ${winner === 'away' ? 'font-semibold text-chalk' : 'text-chalk'}`}
          >
            {match.away.name}
          </span>
        </span>
      </Link>
    </li>
  );
}
