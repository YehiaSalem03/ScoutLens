'use client';

/**
 * The demo card: a non-modal dialog in the corner that says why the thing on screen matters. It
 * takes the visitor from page to page, waits for each stop's `data-demo` element, lights it up and
 * keeps itself off it. On a stop with a button the visitor presses it, asks the card to, or waits
 * and has it pressed. The shortlist, the pick, the man to mark, the plans, a head to head, the
 * fan's questions and seasons, the question for Scout Desk and full time are all in the card, which
 * takes the middle of the screen for them. The page stays usable throughout, and "Look around" folds the card into a pill so the
 * visitor can use the whole site and come back.
 */
import { CHAT_PAGE_STARTERS } from '@scoutlens/shared';
import { Volume2, VolumeX, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/Dialog';
import type { RealLifeId } from '@/lib/demo/real-life';
import { fanAnswers, fanScore, type FanPicks } from '@/lib/demo/score';
import { playSound, roar, setSound, soundOn, unlockSound } from '@/lib/demo/sound';
import { demoStrings as S } from '@/lib/strings-demo';
import {
  answerRace,
  callBetter,
  choosePlan,
  goTo,
  markDone,
  pickPlayer,
  pickQuickest,
  playAgain,
  setGuess,
  updateDemo,
} from './demo-actions';
import { closeDemo, getDemo, startFromHome, type DemoState } from './demo-store';
import { AskPanel } from './AskPanel';
import { ClubPanel } from './ClubPanel';
import { DemoSpotlight } from './DemoSpotlight';
import { FullTime, shownCandidate, shownPlan, shownSide } from './FullTime';
import { GhostCursor } from './GhostCursor';
import { GuessResult, GuessSlider, XG_WORDS } from './GuessPanel';
import { HeadToHead, menDuel, teamDuel } from './HeadToHead';
import { MarkPanel } from './MarkPanel';
import { Matchday } from './Matchday';
import { bringIntoView, focusHeading, marked, onPage, resetCard, tap } from './page-elements';
import { PickPanel } from './PickPanel';
import { PlanPanel } from './PlanPanel';
import { QuickPanel } from './QuickPanel';
import { RacePanel } from './RacePanel';
import { RealLife } from './RealLife';
import { ScoreBadge } from './ScoreBadge';
import { SeasonsPanel } from './SeasonsPanel';
import { ShortlistPanel } from './ShortlistPanel';
import { pathOf, stopPaths, type DemoFacts, type DemoStop } from './types';
import { useMoveSound } from './useMoveSound';
import { useIdle, useStopView } from './useStop';
import { VotePanel } from './VotePanel';

/** How long a stop waits for its page before saying it has not loaded. */
export const STALL_MS = 8000;
/** A change shorter than this (a page that was already there) is not read out. */
const SETTLE_MS = 100;
/** The stops that are all in the card. */
const STAGES: ReadonlySet<DemoStop['act']> = new Set([
  'shortlist',
  'pick',
  'mark',
  'plan',
  'met',
  'vote',
  'quick',
  'race',
  'seasons',
  'club',
  'ask',
  'finish',
]);

/** Which answer each of the fan's scored stops takes. */
const SCORED = { fastest: 'striker', volley: 'volley', race: 'race', seasons: 'titles' } as const;

/**
 * The score so far, from the first question on; null before it. An answer's points wait until its
 * own stop has finished showing whether it was right.
 */
function runningScore({ script, index, done, quick, guess, race, titles }: DemoState) {
  const from = script.stops.findIndex((s) => s.id in SCORED);
  if (from < 0 || index < from) return null;
  const striker = script.strikers?.find((s) => s.playerId === quick)?.key;
  const picks: FanPicks = { striker, volley: guess, race, titles };
  const { id } = script.stops[index]!;
  if (id in SCORED && !done.includes(id)) delete picks[SCORED[id as keyof typeof SCORED]];
  return fanScore(fanAnswers(script, picks));
}

export function DemoCard({ demo }: { demo: DemoState }) {
  return demo.folded ? <DemoPill demo={demo} /> : <OpenCard demo={demo} />;
}

/** The demo put away: no dimming, no cursor, nothing but the way back and the way out. */
function DemoPill({ demo }: { demo: DemoState }) {
  const box = useRef<HTMLDivElement>(null);
  useClearance(() => box.current);
  return (
    <div
      ref={box}
      data-demo-pill
      role="region"
      aria-label={S.pill.name}
      className="demo-pill flex items-center rounded-full p-1 print:hidden"
    >
      <button
        type="button"
        onClick={() => updateDemo({ folded: false })}
        className="flex min-h-11 items-center gap-2 rounded-l-full px-4 text-sm font-bold whitespace-nowrap"
      >
        {S.pill.back}
        <span className="num font-medium">
          {S.progress(demo.index + 1, demo.script.stops.length)}
        </span>
      </button>
      {/* Not an IconButton, whose own ink would fight the pill's. */}
      <button
        type="button"
        aria-label={S.close}
        title={S.close}
        onClick={closeDemo}
        className="demo-pill-close flex size-11 items-center justify-center rounded-r-full"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}

/** The footer and the page's scrolling leave this much room, so nothing stays under the demo. */
function useClearance(element: () => HTMLElement | null): void {
  useEffect(() => {
    const own = element();
    if (!own || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() =>
      root.setProperty('--demo-clearance', `${own.offsetHeight}px`),
    );
    observer.observe(own);
    return () => {
      observer.disconnect();
      root.removeProperty('--demo-clearance');
    };
    // Once, for the element drawn with its owner.
  }, []);
}

function OpenCard({ demo }: { demo: DemoState }) {
  const { script, index, done } = demo;
  const { stops } = script;
  const stop = stops[index]!;
  const last = index === stops.length - 1;
  const over = stop.act === 'finish';
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const here = stopPaths(stop).includes(pathname);
  const landed = stop.lands === pathname;
  const key = `${index}:${stop.id}`;
  /** The stop is all in the card. */
  const stage = STAGES.has(stop.act);
  const uncalled = stop.act === 'met' && !demo.better;
  const asked = stop.act === 'ask' && done.includes(stop.id);
  /** The stop waits for an answer in the card, so there is no Next yet. */
  const unanswered =
    uncalled ||
    (stop.act === 'pick' && !demo.pick) ||
    (stop.act === 'mark' && !demo.mark) ||
    (stop.act === 'plan' && !demo.plan) ||
    (stop.act === 'vote' && !demo.vote) ||
    (stop.act === 'quick' && demo.quick === undefined) ||
    // The race and the thousand seasons have to be seen to their end.
    ((stop.act === 'race' || stop.act === 'seasons') && !done.includes(stop.id)) ||
    (stop.act === 'club' && demo.club === undefined) ||
    (stop.act === 'ask' && !asked);
  /** A choice made in the card has been made, so what follows from it can be said. */
  const answered =
    stage &&
    !unanswered &&
    ['mark', 'plan', 'vote', 'quick', 'race', 'seasons', 'club', 'ask'].includes(stop.act);
  /** A show the answer has set off, which wants the room before it is over. */
  const running =
    (stop.act === 'race' && demo.race !== undefined) || (stop.act === 'seasons' && !!demo.draws);
  const score = script.route === 'fan' ? runningScore(demo) : null;
  const sifted = demo.sifted ?? 0;
  const unsifted = stop.act === 'shortlist' && sifted < 3;

  const inside = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardElement = () => inside.current?.closest<HTMLElement>('[role="dialog"]') ?? null;

  // Moving. `requested` is where this card has sent the router and not yet arrived.
  const [pending, startTransition] = useTransition();
  const requested = useRef(new Set<string>());

  function go(href: string): void {
    requested.current.add(pathOf(href));
    startTransition(() => router.push(href));
  }

  function select(to: number): void {
    // Back is not drawn on the first stop, so focus on it would be lost.
    if (to === 0 && document.activeElement === backRef.current) nextRef.current?.focus();
    // Moving before the card has settled still leaves this as what was last heard.
    heard.current ??= spoken;
    goTo(to);
  }

  function move(to: number): void {
    // The shortlist is worked through and a question answered before going on; nothing after the
    // pick is even known until someone is picked.
    if (to > index && (unanswered || unsifted)) return;
    travel(to);
  }

  function travel(to: number): void {
    const next = stops[to];
    if (!next) return;
    select(to);
    if (onPage(next.href, pathname) && requested.current.size === 0) return;
    go(next.href);
  }

  // A path this card did not ask for is Back, Forward or a link on the page. The first path it sees
  // is where the demo was started from.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current !== pathname) {
      const starting = seen.current === null;
      seen.current = pathname;
      const now = getDemo();
      if (starting && now?.back) {
        // Back from looking around: to the page the card was folded on.
        updateDemo({ back: undefined });
        if (now.back !== window.location.pathname + window.location.search) go(now.back);
      } else if (now) {
        const list = now.script.stops;
        const current = list[now.index]!;
        if (!stopPaths(current).includes(pathname) && !requested.current.has(pathname)) {
          if (starting) go(current.href);
          else {
            const near = list
              .map((s, i) => ({ i, on: stopPaths(s).includes(pathname) }))
              .filter((s) => s.on)
              .sort((a, b) => Math.abs(a.i - now.index) - Math.abs(b.i - now.index))[0];
            if (near) select(near.i);
            else closeDemo();
          }
        }
      }
    }
    if (!pending) requested.current.clear();
    // Only a change of path, or a navigation arriving, is news.
  }, [pathname, pending]);

  const following = stops[index + 1]?.href;
  useEffect(() => {
    if (following) router.prefetch(following);
  }, [following, router]);

  // Waiting for the stop's elements.
  const [stalled, setStalled] = useState<string | null>(null);
  useEffect(() => {
    setStalled(null);
    const timer = setTimeout(() => setStalled(key), STALL_MS);
    return () => clearTimeout(timer);
  }, [key]);
  const { view, forget } = useStopView(stop, key, here, landed);
  /** The move's pitch has the screen, and the card is a strip under it. */
  const matchday = stop.matchday && here ? (view?.target ?? null) : null;
  // Once the guess is in, what the page then shows as the answer is what there is to look at.
  const answer = demo.guess === undefined ? null : (view?.answer ?? null);
  const target = answer ?? view?.target ?? null;
  const opener = view?.opener ?? null;
  const press = view?.press ?? null;
  const keep = answer ?? view?.keep ?? null;
  // What is all in the card waits for no page, so a slow one cannot hold the visitor there.
  const ready = stage || landed || target !== null || opener !== null;
  const phase = ready ? 'ready' : stalled === key ? 'stalled' : 'opening';

  // The button: pressed by anyone, and done once its work shows.
  const [pressed, setPressed] = useState<string | null>(null);
  // A stop come back to is pressed afresh: its page has been drawn again.
  useEffect(() => setPressed(null), [key]);
  useEffect(() => {
    if (!stop.press) return;
    const onClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
      if (!e.target.closest(marked(stop.press!))) return;
      // What the target said before this press no longer counts, unless it is only its being there.
      if (stop.open !== stop.press) forget();
      setPressed(key);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [key, stop.press, forget]);
  const wasPressed = pressed === key;
  const hasButton = stop.press !== undefined;
  const isDone =
    hasButton && (done.includes(stop.id) || landed || (wasPressed && view?.finished === true));
  useEffect(() => {
    if (isDone) markDone(stop.id);
  }, [isDone, stop.id]);
  const waiting = hasButton && !isDone && !wasPressed;
  const toPress = waiting ? (opener ?? press) : null;

  // A tab is only a view: a stop that reads, or was already done, opens it by itself.
  const again = stop.act === 'read' || (stop.tabs === true && done.includes(stop.id));
  useEffect(() => {
    if (!again) return;
    const off = (el: HTMLElement) =>
      el.getAttribute('aria-selected') === 'false' || el.getAttribute('aria-pressed') === 'false';
    if (opener) tap(opener);
    else if (press && off(press)) tap(press);
  }, [again, opener, press]);

  // The cursor, which presses for the visitor.
  const [ghost, setGhost] = useState<{ key: string; to: HTMLElement } | null>(null);
  /** Focus was in the card when the cursor was sent, so it goes back there. */
  const held = useRef(false);
  /** The stop whose opener the cursor pressed, so it goes on to the button. */
  const onward = useRef<string | null>(null);
  const flying = ghost?.key === key;
  function help(): void {
    if (!toPress) return;
    held.current = !!cardElement()?.contains(document.activeElement);
    setGhost({ key, to: toPress });
  }
  useEffect(() => {
    if (onward.current === key && press && waiting) {
      onward.current = null;
      setGhost({ key, to: press });
    }
  }, [key, press, waiting]);
  useIdle(toPress && !flying ? `${key}:${opener ? 'open' : 'press'}` : null, help);

  // A guess: a move's xG is asked once it has played, a season's points at once. Either way the
  // page does not give the answer away before.
  const range = stop.slider ?? { min: 1, max: 99, start: 50, answer: Number(stop.facts['xg']) };
  const guessWords = stop.slider ? S.points : XG_WORDS;
  const [slid, setSlider] = useState<number | null>(null);
  const slider = slid ?? range.start;
  const guessing = stop.act === 'guess' && demo.guess === undefined;
  const asking = guessing && (isDone || !hasButton);
  const moving = stop.press === 'play-move';
  /** The move is running. */
  const playing = moving && wasPressed && !isDone;
  // While a move runs, and once a stop has done what it asked, a phone gives the room to the page
  // or to the answer: the words have been read.
  const compact =
    playing ||
    (stop.act === 'press' && isDone && !stop.tells) ||
    (matchday !== null && isDone) ||
    (stop.act === 'met' && !uncalled) ||
    answered ||
    running;
  const hidden = stop.slider ? 'data-demo-hide-xpts' : 'data-demo-hide-xg';
  useEffect(() => {
    if (!guessing) return;
    document.documentElement.setAttribute(hidden, '');
    return () => document.documentElement.removeAttribute(hidden);
  }, [guessing, hidden]);

  // A move is followed with sound, and full time gets its roar. Any click may be the one that lets
  // sound start, and the page's own Play is one of them.
  useMoveSound(moving ? target : null);
  useEffect(() => {
    if (stop.act === 'finish') roar();
  }, [stop.act]);
  // The odds of a chance: the answer of a guess worth a moment of its own.
  const odds = stop.act === 'guess' && demo.guess !== undefined ? stop.facts['odds'] : undefined;
  useEffect(() => {
    document.addEventListener('click', unlockSound, true);
    return () => document.removeEventListener('click', unlockSound, true);
  }, []);
  const [sound, setSoundState] = useState(soundOn);

  useEffect(() => {
    const shown = target ?? opener;
    if (!shown) return;
    shown.setAttribute('data-demo-here', '');
    return () => shown.removeAttribute('data-demo-here');
  }, [target, opener]);

  useEffect(() => {
    const shown = opener ?? keep;
    if (stage || matchday || !shown) {
      resetCard(cardElement());
      return;
    }
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        bringIntoView(shown, waiting ? press : null, cardElement()),
      );
    };
    place();
    // The page fills in after it shows, which moves and grows things, and the room kept under it
    // for the card arrives late too; until the visitor takes over, follow them.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(document.body);
    // The card grows as its words arrive.
    const own = cardElement();
    if (own) observer?.observe(own);
    const release = () => observer?.disconnect();
    const taken = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    taken.forEach((type) => window.addEventListener(type, release, true));
    return () => {
      release();
      taken.forEach((type) => window.removeEventListener(type, release, true));
      cancelAnimationFrame(frame);
    };
    // Again whenever the card or what it keeps off changes.
  }, [opener, keep, press, isDone, compact, asking, demo.guess, stage, matchday]);

  useClearance(cardElement);

  // Full time is about whoever, or whichever plan, its switch is on.
  const viewed = over ? shownCandidate(demo) : undefined;
  const plan = over ? shownPlan(demo) : undefined;
  const sided = over && script.route === 'fan' ? shownSide(demo) : undefined;
  const about: DemoFacts = {};
  if (plan) about['plan'] = S.plans[plan.id].title;
  else if (sided) about['side'] = S.sides[sided.id].name.toLowerCase();
  else if (viewed) about['pick'] = viewed.name;
  const [shown, chosen] = plan
    ? [plan.key, demo.plan]
    : sided
      ? [sided.key, demo.vote]
      : [viewed?.key, demo.pick];
  if (shown && shown !== chosen) about['whatIf'] = 1;
  // The scout's facts already name the pick: only another one's name takes its place.
  const words = S.stop(
    about['whatIf'] || plan || sided ? { id: stop.id, facts: { ...stop.facts, ...about } } : stop,
  );
  const route = S.routes[script.route];
  const progress = S.progress(index + 1, stops.length);
  const title = phase === 'ready' ? words.title : words.opening;
  const body =
    phase === 'ready'
      ? ((isDone || answered || (stop.act === 'shortlist' && !unsifted)) && words.after) ||
        words.body
      : phase === 'stalled'
        ? last
          ? S.stalledLast
          : S.stalled
        : '';
  // The shortlist's filters are in the card, so there is no cursor to send for them.
  const helping = phase === 'ready' && (unsifted || (waiting && (toPress !== null || flying)));
  const lockIn = phase === 'ready' && asking;
  const action = helping
    ? S.doIt
    : lockIn
      ? S.guess.lock
      : last
        ? stop.act === 'finish'
          ? S.full.explore
          : S.finish
        : phase === 'stalled'
          ? S.skipStalled
          : S.next;
  // One yellow button at a time: while the page's button glows, this one is quiet, as it is at full
  // time, where writing to us is the one. Pressed but still at work, going on is allowed, not urged.
  const urged = !helping && stop.act !== 'finish' && (!hasButton || isDone || phase === 'stalled');
  // Once the stop has been read and done, the page is worth a look of its own.
  const below = stop.act === 'met' || stop.act === 'ask';
  const canLook = below
    ? !unanswered
    : !stage && phase === 'ready' && (!hasButton || isDone) && !lockIn;
  const explores = canLook || (stop.act === 'shortlist' && !unsifted);
  const search = stops.find((s) => s.act === 'shortlist')?.facts['search'] as string | undefined;
  const real = stop.facts['real'] as RealLifeId | undefined;
  const duel = stop.duel ? menDuel(stop.duel) : stop.teams ? teamDuel(stop.teams) : null;
  /** After a choice made in the card: the button just pressed is done with, so go on to Next. */
  const focusNext = () => requestAnimationFrame(() => nextRef.current?.focus());

  function sift(): void {
    setSifted(sifted + 1);
    // Once the last is on, going on is all there is to do.
    if (sifted === 2) focusNext();
  }
  const setSifted = (n: number) => updateDemo({ sifted: n });

  /** A page a card links to, with the demo put away so that the link does not end it. */
  function seePage(href: string): void {
    lookAround();
    router.push(href);
  }

  function lookAround(): void {
    updateDemo({ folded: true, back: window.location.pathname + window.location.search });
    // Once the pill is there to take it.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[data-demo-pill] button')?.focus(),
    );
  }

  function onAction({ detail }: ReactMouseEvent): void {
    // A click made by Enter or Space counts no presses.
    const byKeyboard = detail === 0;
    unlockSound();
    if (unsifted) {
      playSound('turn');
      sift();
    } else if (helping) help();
    else if (lockIn) {
      setGuess(slider);
      if (stop.facts['odds'] !== undefined) roar('goal-applause');
    } else if (last) finish(!byKeyboard);
    else move(index + 1);
  }

  /** Back to the opening question, which lists the jobs there are. */
  function another(): void {
    closeDemo();
    if (!startFromHome()) router.push('/?ask=1');
  }

  // Read out each change, but not what the dialog itself announces as it opens.
  const spoken = body ? `${progress}. ${title}. ${body}` : `${progress}. ${title}`;
  const heard = useRef<string | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      if (heard.current !== null && heard.current !== spoken) setSaid(spoken);
      heard.current = spoken;
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [spoken]);

  /** Moves focus to what has just appeared in the card, unless it is out in the page. */
  function hand(selector: string): void {
    const at = document.activeElement;
    if (at === document.body || cardElement()?.contains(at))
      [...(inside.current?.querySelectorAll<HTMLElement>(selector) ?? [])]
        // A choice can be drawn twice, one of them for a phone: the one on screen takes it.
        .find((el) => el.getClientRects().length > 0)
        ?.focus({ preventScroll: true });
  }
  // A question has no Next: focus goes to its first answer.
  useEffect(() => {
    if (unanswered) hand('[data-answer]');
  }, [unanswered]);
  // The slider comes in above the button, where Tab alone would not find it.
  useEffect(() => {
    if (lockIn) hand('input[type="range"]');
  }, [lockIn]);
  // At full time the button last pressed is now the way out: the three to choose from come first.
  useEffect(() => {
    if (over) hand('[role="tab"][aria-selected="true"]');
  }, [over]);

  /** A ring on the page's heading is for a keyboard; `quiet` when a pointer closed the demo. */
  function finish(quiet = false): void {
    focusHeading(quiet);
    closeDemo();
  }

  function onKeyDown(e: ReactKeyboardEvent): void {
    // The arrows move the slider when it has focus.
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target instanceof HTMLInputElement)
      return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    move(index + (e.key === 'ArrowRight' ? 1 : -1));
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => !open && finish()}
        title={title}
        ownTitle
        ownDescription
        variant="corner"
        className={cn(
          stage && 'demo-stage',
          matchday && 'demo-strip',
          stop.act === 'finish' && 'demo-full',
          (stop.act === 'race' || stop.act === 'seasons') && 'demo-wide',
        )}
        initialFocus={nextRef}
        // What is on top closes first: the pitch's goal card, or a dialog opened over this one,
        // which for a moment may not be listening yet.
        onEscapeKeyDown={(e) => {
          const above = '[data-scoutlens-modal], #content [role="group"][data-hero-mark]';
          if (document.querySelector(above)) e.preventDefault();
        }}
      >
        {/* Any click in the card may be the one that lets sound start. */}
        <div
          ref={inside}
          onKeyDown={onKeyDown}
          onClickCapture={unlockSound}
          className="demo-card space-y-3 p-4"
        >
          <div className="demo-head flex items-start justify-between gap-2">
            <div className="min-w-0 pt-1">
              <p className={cn('demo-aside text-sm text-chalk-2', compact && 'max-sm:hidden')}>
                {route.name}: {route.title}
              </p>
              <DialogTitle
                // Full time has its loud words below: the title keeps to the headings' size.
                className={cn('type-display leading-tight', over ? 'text-base' : 'text-lg')}
              >
                {title}
              </DialogTitle>
            </div>
            <div className="demo-tools flex shrink-0 items-center">
              {score !== null && !over && <ScoreBadge score={score} />}
              <IconButton
                label={S.sound}
                aria-pressed={sound}
                onClick={() => {
                  setSound(!sound);
                  setSoundState(!sound);
                  if (!sound) playSound('kick');
                }}
                className="size-11"
              >
                {sound ? (
                  <Volume2 aria-hidden="true" className="size-5" />
                ) : (
                  <VolumeX aria-hidden="true" className="size-5" />
                )}
              </IconButton>
              <IconButton label={S.close} onClick={(e) => finish(e.detail > 0)} className="size-11">
                <X aria-hidden="true" className="size-5" />
              </IconButton>
            </div>
          </div>
          {/* At full time the switch says who was signed, so these words are only read out. */}
          <DialogDescription
            className={cn('text-base text-chalk', compact && 'max-sm:sr-only', over && 'sr-only')}
          >
            {body}
          </DialogDescription>
          {phase === 'ready' && real && <RealLife id={real} />}
          {lockIn && (
            <GuessSlider value={slider} onChange={setSlider} range={range} words={guessWords} />
          )}
          {stop.act === 'guess' && demo.guess !== undefined && (
            <GuessResult guess={demo.guess} range={range} words={guessWords} facts={stop.facts} />
          )}
          {odds !== undefined && (
            <p
              data-testid="odds"
              className="type-display num text-center text-5xl leading-none text-chalk"
            >
              {S.odds(Number(odds))}
            </p>
          )}
          {explores && !below && words.explore && (
            <p className="demo-aside text-sm text-chalk-2">{words.explore}</p>
          )}
          {stop.act === 'shortlist' && (
            <ShortlistPanel facts={stop.facts} sifted={sifted} onSift={sift} />
          )}
          {stop.act === 'pick' && script.candidates && (
            <PickPanel
              candidates={script.candidates}
              picked={demo.pick}
              {...(search ? { search, onSearch: () => seePage(search) } : {})}
              onPick={(key) => {
                playSound('turn');
                pickPlayer(key);
                // The button just pressed is turned away: go on to the next one.
                focusNext();
              }}
            />
          )}
          {stop.act === 'mark' && script.marks && (
            <MarkPanel
              marks={script.marks}
              chosen={demo.mark}
              onMark={(key) => {
                playSound('turn');
                const first = !demo.mark;
                updateDemo({ mark: key });
                if (first) focusNext();
              }}
            />
          )}
          {stop.act === 'plan' && script.plans && (
            <PlanPanel
              plans={script.plans}
              chosen={demo.plan}
              onChoose={(key) => {
                playSound('turn');
                choosePlan(key);
                focusNext();
              }}
            />
          )}
          {stop.act === 'met' && duel && (
            <HeadToHead
              facts={stop.facts}
              view={duel}
              called={demo.better}
              onCall={(side) => {
                playSound('turn');
                callBetter(side);
                // Next has only now been drawn.
                focusNext();
              }}
            />
          )}
          {stop.act === 'vote' && (
            <VotePanel
              voted={demo.vote}
              onVote={(vote) => {
                playSound('turn');
                const first = !demo.vote;
                updateDemo({ vote });
                if (first) focusNext();
              }}
            />
          )}
          {stop.act === 'quick' && script.strikers && (
            <QuickPanel
              strikers={script.strikers}
              facts={stop.facts}
              picked={demo.quick}
              onPick={(id) => {
                playSound('turn');
                pickQuickest(id);
                focusNext();
              }}
              onLanded={() => markDone(stop.id)}
            />
          )}
          {stop.act === 'race' && script.race && (
            <RacePanel
              key={key}
              race={script.race}
              picked={demo.race}
              landed={done.includes(stop.id)}
              onPick={(match) => {
                playSound('turn');
                answerRace(match);
              }}
              onLanded={() => {
                markDone(stop.id);
                focusNext();
              }}
            />
          )}
          {stop.act === 'seasons' && script.seasons && (
            <SeasonsPanel
              key={key}
              seasons={script.seasons}
              guess={demo.titles}
              draws={demo.draws}
              first={Number(stops.at(-1)!.facts['titles'])}
              landed={done.includes(stop.id)}
              onPlay={(guess) => {
                playSound('turn');
                playAgain(guess);
              }}
              onLanded={() => {
                if (getDemo()?.done.includes(stop.id)) return;
                markDone(stop.id);
                focusNext();
              }}
            />
          )}
          {stop.act === 'club' && script.seasons && (
            <ClubPanel
              seasons={script.seasons}
              picked={demo.club}
              onPick={(club) => {
                playSound('turn');
                updateDemo({ club });
                if (club !== undefined) focusNext();
              }}
              onSkip={() => travel(index + 1)}
              onWatch={seePage}
            />
          )}
          {stop.act === 'ask' && (
            <AskPanel
              key={key}
              teamId={Number(stop.facts['teamId'])}
              {...(script.route === 'fan' ? { question: CHAT_PAGE_STARTERS.team[0] } : {})}
              asked={asked}
              onAsk={() => {
                markDone(stop.id);
                focusNext();
              }}
            />
          )}
          {explores && below && words.explore && (
            <p className="demo-aside text-sm text-chalk-2">{words.explore}</p>
          )}
          {over && <FullTime demo={demo} />}
          <div className="demo-foot flex flex-wrap items-center justify-between gap-3">
            <div className={cn('space-y-1 text-sm text-chalk-2', compact && 'max-sm:hidden')}>
              <p className="flex items-center gap-3">
                {/* The dots give their room to "Look around", so the card stays as short. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    'demo-aside relative flex items-center gap-1.5',
                    canLook && 'sm:hidden',
                    over && 'hidden',
                  )}
                >
                  <span className="absolute inset-x-0 h-0.5 bg-line-strong" />
                  {stops.map((s, i) => (
                    <span
                      key={s.id}
                      className={cn(
                        'relative size-2.5 rounded-full',
                        i === index ? 'bg-(--handle)' : 'bg-magnet-neutral',
                      )}
                    />
                  ))}
                </span>
                <span className="num">{progress}</span>
                {over && <span>{S.full.builtBy}</span>}
              </p>
              {!over && (
                <p className="demo-aside">
                  {S.timeLeft(stops.slice(index).reduce((sum, s) => sum + s.seconds, 0))}
                </p>
              )}
            </div>
            {/* Full time has three ways on, which share a phone's width. */}
            <div
              className={cn(
                'ml-auto flex flex-wrap justify-end gap-2',
                over && 'max-sm:w-full max-sm:*:flex-auto max-sm:*:px-2',
              )}
            >
              {index > 0 && (
                <Button ref={backRef} onClick={() => move(index - 1)} className="min-h-11">
                  {S.back}
                </Button>
              )}
              {over && (
                <Button onClick={another} className="min-h-11">
                  {S.full.another}
                </Button>
              )}
              {canLook && (
                <Button onClick={lookAround} className="min-h-11">
                  {S.lookAround}
                </Button>
              )}
              {!unanswered && (
                <Button
                  ref={nextRef}
                  variant={urged || lockIn ? 'primary' : 'secondary'}
                  onClick={onAction}
                  className="min-h-11 min-w-20"
                >
                  {action}
                </Button>
              )}
            </div>
          </div>
          <p role="status" className="sr-only">
            {said}
          </p>
        </div>
      </Dialog>
      <DemoSpotlight
        target={stage || matchday ? null : (target ?? opener)}
        press={toPress}
        label={opener && stop.open !== stop.press ? S.open : S.press}
        stage={stage}
      />
      {matchday && <Matchday key={key} story={matchday} />}
      {ghost && flying && (
        <GhostCursor
          from={nextRef.current}
          to={ghost.to}
          onEnd={(clicked) => {
            if (clicked && ghost.to === opener) onward.current = key;
            // A tab the cursor pressed takes focus into the page, and a link pressed there drops it.
            if (clicked && held.current) nextRef.current?.focus({ preventScroll: true });
            setGhost(null);
          }}
        />
      )}
    </>
  );
}
