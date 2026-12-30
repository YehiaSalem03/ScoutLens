'use client';

/**
 * The season played 1,000 times: the visitor guesses how often Leicester win it, presses one button,
 * and the thousand seasons fill in as dots, one each. The first run is the same for everyone and is
 * what the guess is scored against; another run is a new draw.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { LEICESTER } from '@/lib/demo/cast';
import { FIRST_SEED, playSeasons, type PackedSeason } from '@/lib/demo/seasons';
import { playMurmur, roar } from '@/lib/demo/sound';
import { demoStrings as S } from '@/lib/strings-demo';
import { GuessSlider } from './GuessPanel';
import { prefersReducedMotion } from './page-elements';

const P = S.seasons;
const SEASONS = 1000;
/** How long the thousand take to fill in. */
const FILL_MS = 6000;
const COLUMNS = 50;
const CELL = 10;
const WORDS = { label: P.label, value: P.value };

/** One dot a season, in the order they were played. A title is bigger as well as yellow. */
function Board({
  champions,
  filling,
}: {
  champions: readonly number[] | undefined;
  filling: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${COLUMNS * CELL} ${(SEASONS / COLUMNS) * CELL}`}
      className="h-auto w-full"
    >
      {Array.from({ length: SEASONS }, (_, i) => {
        const ours = champions?.[i] === LEICESTER;
        return (
          <circle
            key={i}
            cx={(i % COLUMNS) * CELL + CELL / 2}
            cy={Math.floor(i / COLUMNS) * CELL + CELL / 2}
            r={!champions ? 2 : ours ? 4.6 : 2.6}
            className={cn(
              !champions ? 'fill-line-strong' : ours ? 'fill-magnet-yellow' : 'fill-magnet-neutral',
              filling && 'demo-season-dot',
            )}
            style={filling ? { animationDelay: `${(i * FILL_MS) / SEASONS}ms` } : undefined}
          />
        );
      })}
    </svg>
  );
}

export function SeasonsPanel({
  seasons,
  guess,
  draws = 0,
  first,
  landed,
  onPlay,
  onLanded,
}: {
  seasons: PackedSeason;
  /** The visitor's guess, once the seasons have been played. */
  guess: number | undefined;
  /** How many times the thousand have been played. */
  draws: number | undefined;
  /** Leicester's titles in the first run, which the score keeps to. */
  first: number;
  landed: boolean;
  onPlay: (guess: number) => void;
  onLanded: () => void;
}) {
  const [slider, setSlider] = useState(SEASONS / 2);
  const [filling, setFilling] = useState(() => draws > 0 && !landed);
  const played = useMemo(
    () => (draws > 0 ? playSeasons(seasons, FIRST_SEED + draws - 1, SEASONS) : null),
    [seasons, draws],
  );
  const ours = played?.clubs.find((c) => c.teamId === LEICESTER)?.titles ?? 0;
  const [shown, setShown] = useState(0);
  const done = useRef(onLanded);
  done.current = onLanded;

  useEffect(() => {
    if (!filling || !played) return;
    const finish = () => {
      setFilling(false);
      done.current();
    };
    if (prefersReducedMotion()) return finish();
    const crowd = playMurmur('build-rise');
    const begun = performance.now();
    let at = 0;
    let titles = 0;
    let frame = requestAnimationFrame(function step(now) {
      const reached = Math.min(SEASONS, Math.floor(((now - begun) / FILL_MS) * SEASONS));
      const before = titles;
      for (; at < reached; at += 1) if (played.champions[at] === LEICESTER) titles += 1;
      if (titles > before) {
        crowd.lift();
        setShown(titles);
      }
      if (reached < SEASONS) frame = requestAnimationFrame(step);
      else {
        roar('goal-applause');
        finish();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      crowd.stop(0.8);
    };
  }, [filling, played]);

  const count = filling ? shown : ours;
  const settled = played !== null && !filling;
  const clubs = played?.clubs.slice(0, 5);
  const most = clubs?.[0]?.titles ?? 1;

  function press(): void {
    if (filling) return;
    setShown(0);
    if (!prefersReducedMotion()) setFilling(true);
    onPlay(guess ?? slider);
    // With nothing to watch, the run is over as it starts.
    if (prefersReducedMotion()) done.current();
  }

  return (
    <div className="space-y-3" data-testid="seasons">
      {draws === 0 && (
        <GuessSlider
          value={slider}
          onChange={setSlider}
          range={{ min: 0, max: SEASONS, start: SEASONS / 2, answer: first, step: 10 }}
          words={WORDS}
          answer
        />
      )}
      <Button
        variant={draws === 0 ? 'primary' : 'secondary'}
        data-play
        aria-disabled={filling}
        onClick={press}
        className={cn('w-full justify-center', draws === 0 ? 'min-h-14 text-lg!' : 'min-h-11')}
      >
        {filling ? P.playing : draws === 0 ? P.play : P.again}
      </Button>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:items-center">
        <div className="rounded-board border-2 border-line-strong bg-slate-2 p-2">
          <p className="flex items-baseline justify-center gap-2" aria-hidden="true">
            <span className="text-sm text-chalk-2">{P.count}</span>
            <span data-testid="seasons-count" className="num type-display text-3xl text-chalk">
              {played ? count : '?'}
            </span>
            <span className="text-sm text-chalk-2">{P.of(SEASONS)}</span>
          </p>
          <Board key={draws} champions={played?.champions} filling={filling} />
          <p className="sr-only">{P.board}</p>
        </div>
        {/* Its room is kept, with empty tracks until the dots are in, so nothing jumps. */}
        <div className={cn('space-y-1', !settled && 'max-sm:hidden')}>
          <p className="text-sm font-bold text-chalk">{P.most}</p>
          {!settled && (
            <div aria-hidden="true" data-testid="seasons-waiting" className="space-y-1">
              {Array.from({ length: 5 }, (_, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm text-chalk-2"
                >
                  <span>?</span>
                  <span className="h-3 rounded-token bg-slate-2" />
                  <span className="text-right">?</span>
                </div>
              ))}
            </div>
          )}
          <ul aria-label={P.most} className="space-y-1">
            {(settled ? clubs : undefined)?.map((c) => {
              const us = c.teamId === LEICESTER;
              return (
                <li
                  key={c.teamId}
                  data-testid="seasons-club"
                  className={cn(
                    'grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm',
                    us ? 'font-bold text-chalk' : 'text-chalk-2',
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  <span aria-hidden="true" className="flex h-3 rounded-token bg-slate-2">
                    <span
                      className={cn('rounded-token', us ? 'bg-magnet-yellow' : 'bg-magnet-neutral')}
                      style={{ width: `${(c.titles / most) * 100}%` }}
                    />
                  </span>
                  <span className="num text-right">{c.titles}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p role="status" className="min-h-10 text-center text-base text-chalk sm:min-h-6">
        {settled && (draws > 1 ? P.another(ours, first) : P.result(ours, guess ?? slider))}
      </p>
    </div>
  );
}
