'use client';

import Link from 'next/link';
import { forwardRef } from 'react';
import type { CSSProperties } from 'react';
import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import type { ShotCard } from './hero-data';

/**
 * What one shot was, written the way football people say it. A goal shows the match (opponent and
 * venue, score, gameweek and date), the chance, and a "Watch the goal" button that plays the
 * preview on the pitch; once it has played, the goal's key moment opens from here. Any other shot gets a
 * lighter card (minute, xG, outcome) with no replay. Every line is left out when its data is: a
 * goal with no match in the list shows only the chance, never a guess.
 */
export const GoalCard = forwardRef<
  HTMLDivElement,
  {
    card: ShotCard;
    /** The goal's preview has played, so the replay link is offered. */
    previewed: boolean;
    onWatch: () => void;
    style?: CSSProperties;
    onPointerEnter?: () => void;
    onPointerLeave?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
  }
>(function GoalCard({ card, previewed, onWatch, style, ...handlers }, ref) {
  const C = strings.home.hero.card;
  const m = card.match;
  const score =
    m && m.homeScore !== null && m.awayScore !== null
      ? `${m.home} ${m.homeScore}-${m.awayScore} ${m.away}`
      : null;
  return (
    <div
      ref={ref}
      role="group"
      aria-label={C.cardLabel(card.isGoal, card.minute)}
      data-hero-mark=""
      data-testid="goal-card"
      style={style}
      className={cn(
        'absolute z-30 w-64 space-y-2 rounded-board border-2 p-3 text-base shadow-(--glow-handle)',
        card.isGoal ? 'border-line-strong bg-slate' : 'border-line bg-slate/95 text-chalk-2',
      )}
      {...handlers}
    >
      {m?.opponent && (
        <p className="text-lg font-semibold leading-tight text-chalk">
          {C.versus(m.opponent, m.venue)}
        </p>
      )}
      {score && <p className="num text-chalk">{score}</p>}
      {m && <p className="text-chalk-2">{C.gameweek(m.week, m.date)}</p>}
      <p className="num text-chalk">{C.chance(card.minute, card.xg, card.bodyPart)}</p>
      {!card.isGoal && <p className="text-chalk-2">{card.outcome}</p>}
      {card.isGoal && (
        <div className="flex flex-col items-start gap-2 pt-1">
          <button
            type="button"
            onClick={onWatch}
            className="min-h-11 rounded-ctl border border-line-strong bg-slate-2 px-3 text-sm font-medium text-chalk hover:bg-slate md:min-h-0 md:py-1.5"
          >
            {C.watch}
          </button>
          {previewed && card.replayHref && (
            <Link
              href={card.replayHref}
              className="inline-flex min-h-11 items-center text-sm font-medium underline md:min-h-0"
            >
              {C.replay}
            </Link>
          )}
        </div>
      )}
    </div>
  );
});
