/**
 * The title race: the top five as magnets on lanes, played match by match. It stops halfway for the
 * visitor to say when Leicester went top for good, then runs on to the end. A lane's place down the
 * board is the club's place among the five, so an overtake is seen as one lane sliding past.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { LEICESTER } from '@/lib/demo/cast';
import { HALFWAY, raceChoices, type TitleRace } from '@/lib/demo/race';
import { playMurmur, roar } from '@/lib/demo/sound';
import { demoStrings as S } from '@/lib/strings-demo';
import { prefersReducedMotion } from './page-elements';

const R = S.race;
/** How long a match stays on screen: up to halfway, after it, near the answer and on it. */
const FIRST_MS = 300;
const SECOND_MS = 360;
const NEAR_MS = 600;
const HOLD_MS = 1500;

export function RacePanel({
  race,
  picked,
  landed,
  onPick,
  onLanded,
}: {
  race: TitleRace;
  picked: number | undefined;
  /** The race has been run to its end once. */
  landed: boolean;
  onPick: (match: number) => void;
  onLanded: () => void;
}) {
  const length = race.clubs[0]!.points.length;
  const answered = picked !== undefined;
  const until = answered ? length : HALFWAY;
  const [match, setMatch] = useState(() => (landed ? length : answered ? HALFWAY : 1));
  const done = useRef(onLanded);
  done.current = onLanded;

  useEffect(() => {
    if (landed) return;
    if (prefersReducedMotion()) {
      setMatch(until);
      if (until === length) done.current();
      return;
    }
    const crowd = playMurmur();
    let at = answered ? HALFWAY : 1;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      if (at >= until) {
        crowd.stop(1);
        if (until === length) done.current();
        return;
      }
      const near = race.topForGood - at;
      const ms = !answered
        ? FIRST_MS
        : near === 0
          ? HOLD_MS
          : near > 0 && near <= 2
            ? NEAR_MS
            : SECOND_MS;
      timer = setTimeout(() => {
        at += 1;
        setMatch(at);
        if (answered && at === race.topForGood) {
          crowd.lift();
          roar('goal-goool');
        }
        wait();
      }, ms);
    };
    setMatch(at);
    wait();
    return () => {
      clearTimeout(timer);
      crowd.stop();
    };
  }, [answered, until, length, landed, race]);

  const top = Math.max(...race.clubs.map((c) => c.points.at(-1)!));
  const at = match - 1;
  const leader = race.clubs.find((c) => c.places[at] === 1)!;
  const stopped = !answered && match === HALFWAY;
  const over = match === length;
  const [first, second] = race.clubs;
  const gap = first!.points.at(-1)! - second!.points.at(-1)!;

  return (
    <div className="space-y-3" data-testid="race">
      <div
        className="demo-race rounded-board border-2 border-line-strong bg-slate-2 p-2 sm:p-3"
        data-flash={answered && !over && match === race.topForGood ? '' : undefined}
      >
        <p className="type-display num text-center text-3xl leading-none text-chalk">
          {R.counter(match)}
        </p>
        <ol
          aria-label={R.lanes}
          className="relative mt-2 h-[calc(var(--lane)*5)] [--lane:2.25rem] sm:[--lane:2.75rem]"
        >
          {race.clubs.map((c) => {
            const ours = c.teamId === LEICESTER;
            const points = c.points[at]!;
            const place = c.places[at]!;
            const along = { left: `${(points / top) * 100}%` };
            return (
              <li
                key={c.teamId}
                data-testid="race-lane"
                aria-label={R.lane(place, c.name, points)}
                className="demo-lane absolute inset-x-0 top-0 grid h-(--lane) grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]"
                style={{ transform: `translateY(calc(var(--lane) * ${place - 1}))` }}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'text-sm leading-tight',
                    ours ? 'font-bold text-chalk' : 'text-chalk-2',
                  )}
                >
                  {c.name}
                </span>
                {/* Room on the right for the magnet of the longest lane and its points. */}
                <span aria-hidden="true" className="relative mr-16 h-full">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
                  <span
                    className={cn(
                      'demo-lane-trail absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-token',
                      ours ? 'bg-magnet-yellow' : 'bg-line-strong',
                    )}
                    style={{ width: along.left }}
                  />
                  <span
                    className="demo-lane-magnet absolute top-1/2 flex -translate-y-1/2 items-center gap-1.5"
                    style={along}
                  >
                    <span
                      className={cn(
                        'type-display flex size-7 items-center justify-center rounded-full text-sm shadow-magnet sm:size-8',
                        ours
                          ? 'bg-magnet-yellow text-magnet-yellow-ink'
                          : 'bg-magnet-neutral text-magnet-ink',
                      )}
                    >
                      {initialsOf(c.name)}
                    </span>
                    <span
                      className={cn(
                        'num text-base',
                        ours ? 'font-bold text-chalk' : 'text-chalk-2',
                      )}
                    >
                      {points}
                    </span>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p role="status" className="min-h-10 text-center text-base text-chalk sm:min-h-6">
        {over && answered
          ? R.verdict(picked === race.topForGood, race.topForGood, gap)
          : answered
            ? R.running
            : stopped
              ? R.halfway(HALFWAY, leader.name)
              : R.watching}
      </p>
      <div role="group" aria-label={R.question} className="space-y-1">
        <p aria-hidden="true" className="text-center text-sm font-bold text-chalk">
          {R.question}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {raceChoices(race)?.map((choice, i) => {
            const mine = choice === picked;
            const open = stopped && !answered;
            const right = over && answered && choice === race.topForGood;
            return (
              <button
                key={choice}
                type="button"
                data-race={choice}
                {...(i === 0 ? { 'data-answer': true } : {})}
                aria-pressed={mine}
                // Not before the race has stopped, and the first answer stands.
                aria-disabled={!open}
                onClick={() => open && onPick(choice)}
                className={cn(
                  'flex min-h-11 flex-col items-center justify-center rounded-board border-2 bg-slate-2 px-1 py-1 text-center',
                  open || mine ? 'border-(--handle)' : 'border-line-strong',
                  open && 'hover:bg-slate',
                )}
              >
                <span
                  className={cn(
                    'type-display text-base',
                    open || mine ? 'text-chalk' : 'text-chalk-2',
                  )}
                >
                  {R.choice(choice)}
                </span>
                {(mine || right) && (
                  <span className="text-sm font-bold text-chalk">
                    {[mine && S.quick.yours, right && R.answer].filter(Boolean).join(', ')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
