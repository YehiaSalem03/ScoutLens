'use client';

import { Play } from 'lucide-react';
import { m } from 'motion/react';
import Link from 'next/link';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { useRowMotion } from '@/components/motion/row-motion';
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
export function FixtureStrip({
  match,
  late = false,
  index = 0,
}: {
  match: MatchSummary;
  late?: boolean;
  /** Position within its gameweek: the strips fade and lift in one after another. */
  index?: number;
}) {
  // Layout animation stays off: the list is never re-sorted.
  const motion = useRowMotion(index, 99);
  // A game played well outside its gameweek's dates shows its real date in full, year included.
  const day = late ? formatDayYear(match.match_date) : formatDay(match.match_date);
  const winner = winnerOf(match);
  const scored = match.home_score !== null && match.away_score !== null;
  return (
    <m.li {...motion} data-reveal="" data-testid="match-row">
      <Link
        href={`/matches/${match.match_id}/replay?comp=${encodeURIComponent(match.comp_season)}`}
        className="group relative flex flex-col gap-2 rounded-board border border-line bg-slate px-4 py-3 transition-[background-color,transform,box-shadow] duration-(--dur-1) hover:bg-slate-2 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-[var(--glow-handle)] motion-safe:focus-visible:-translate-y-0.5 motion-safe:focus-visible:shadow-[var(--glow-handle)] sm:flex-row sm:items-center sm:gap-4 sm:pr-24"
      >
        <span className="sr-only">
          {T.stripLabel(match.home.name, match.home_score, match.away_score, match.away.name, day)}
        </span>
        {/* On phones the pill sits in the corner: this row is as tall as it, so the names start below. */}
        <span aria-hidden="true" className="w-28 shrink-0 text-sm text-chalk-2 max-sm:min-h-7.5">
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
              <MagnetDrop>
                <ScoreDisc score={match.home_score} side="home" />
              </MagnetDrop>
              <MagnetDrop delay={0.09}>
                <ScoreDisc score={match.away_score} side="away" />
              </MagnetDrop>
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
        <span
          aria-hidden="true"
          data-testid="watch-chip"
          className="pointer-events-none absolute right-3 top-3 inline-flex w-20 items-center justify-center gap-1 rounded-token border border-line-strong bg-slate-2 px-2 py-1 text-sm text-chalk opacity-0 transition-opacity duration-(--dur-1) group-hover:opacity-100 group-focus-visible:opacity-100 sm:top-1/2 sm:-translate-y-1/2 [@media(hover:none)]:opacity-100"
        >
          <Play className="size-3.5 fill-current" />
          {T.watch}
        </span>
      </Link>
    </m.li>
  );
}
