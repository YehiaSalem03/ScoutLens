'use client';

/**
 * The demo card: a non-modal dialog in the corner that says why the thing on screen matters. It
 * takes the visitor from page to page, waits for each stop's `data-demo` element, lights it up and
 * scrolls it into the room beside the card. On a stop with a button the visitor presses it, asks the
 * card to, or waits and has it pressed. The page stays usable throughout.
 */
import { X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/Dialog';
import { demoStrings as S } from '@/lib/strings-demo';
import { closeDemo, getDemo, goTo, markDone, type DemoState } from './demo-store';
import { DemoSpotlight } from './DemoSpotlight';
import { GhostCursor } from './GhostCursor';
import { bringIntoView, focusHeading, marked, visible } from './page-elements';
import { pathOf, stopPaths, type DemoStop } from './types';

/** How long a stop waits for its page before saying it has not loaded. */
export const STALL_MS = 8000;
/** How long a button waits for the visitor before the cursor presses it. */
export const IDLE_MS = 12_000;
/** A change shorter than this (a page that was already there) is not read out. */
const SETTLE_MS = 100;

/** What of the stop is on the page. */
interface View {
  key: string;
  /** What the stop is about. */
  target: HTMLElement | null;
  /** What has to be pressed before the target shows. */
  opener: HTMLElement | null;
  press: HTMLElement | null;
  /** The target says its button has done its work. */
  finished: boolean;
}

const NOTHING: Omit<View, 'key'> = { target: null, opener: null, press: null, finished: false };

function lookFor(stop: DemoStop, landed: boolean): Omit<View, 'key'> {
  if (landed) return { ...NOTHING, target: stop.shows ? visible(marked(stop.shows)) : null };
  const target = visible(marked(stop.target));
  return {
    target,
    opener: !target && stop.open ? visible(marked(stop.open)) : null,
    press: target && stop.press ? visible(marked(stop.press)) : null,
    finished: target?.hasAttribute('data-demo-done') ?? false,
  };
}

const same = (a: View, b: View) =>
  (Object.keys(a) as (keyof View)[]).every((field) => a[field] === b[field]);

/** Watches the page for the stop's elements. Null until it has looked. */
function useStopView(stop: DemoStop, key: string, here: boolean, landed: boolean) {
  const [view, setView] = useState<View | null>(null);
  useLayoutEffect(() => {
    if (!here) return;
    const look = () => {
      const next = { key, ...lookFor(stop, landed) };
      setView((now) => (now && same(now, next) ? now : next));
    };
    const observer = new MutationObserver(look);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'data-demo-done'],
    });
    look();
    return () => observer.disconnect();
  }, [key, here, landed]);
  const forget = useCallback(() => setView((now) => now && { ...now, finished: false }), []);
  return { view: here && view?.key === key ? view : null, forget };
}

/** Runs `act` after the visitor has left the page alone for a while. */
function useIdle(active: string | null, act: () => void): void {
  const latest = useRef(act);
  latest.current = act;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Not while another dialog is up, or while focus is in the page: typing there, or reading
        // it with a screen reader.
        const busy =
          document.hidden ||
          document.querySelector('[data-scoutlens-modal]') !== null ||
          document.getElementById('content')?.contains(document.activeElement);
        if (busy) wait();
        else latest.current();
      }, IDLE_MS);
    };
    const events = ['keydown', 'pointerdown', 'wheel', 'touchmove', 'scroll', 'input'] as const;
    events.forEach((type) => window.addEventListener(type, wait, true));
    wait();
    return () => {
      events.forEach((type) => window.removeEventListener(type, wait, true));
      clearTimeout(timer);
    };
  }, [active]);
}

export function DemoCard({ demo }: { demo: DemoState }) {
  const { script, index, done } = demo;
  const { stops } = script;
  const stop = stops[index]!;
  const last = index === stops.length - 1;
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const here = stopPaths(stop).includes(pathname);
  const landed = stop.lands === pathname;
  const key = `${index}:${stop.id}`;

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
    const next = stops[to];
    if (!next) return;
    select(to);
    if (pathOf(next.href) === pathname && requested.current.size === 0) return;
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
      if (now) {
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
  const target = view?.target ?? null;
  const opener = view?.opener ?? null;
  const press = view?.press ?? null;
  const ready = landed || target !== null || opener !== null;
  const phase = ready ? 'ready' : stalled === key ? 'stalled' : 'opening';

  // The button: pressed by anyone, and done once its work shows.
  const [pressed, setPressed] = useState<string | null>(null);
  useEffect(() => {
    if (!stop.press) return;
    const onClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
      if (!e.target.closest(marked(stop.press!))) return;
      // What the target said before this press no longer counts.
      forget();
      setPressed(key);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [key, stop.press, forget]);
  const wasPressed = pressed === key;
  const isDone =
    stop.act === 'press' &&
    (done.includes(stop.id) || landed || (wasPressed && view?.finished === true));
  useEffect(() => {
    if (isDone) markDone(stop.id);
  }, [isDone, stop.id]);
  const waiting = stop.act === 'press' && !isDone && !wasPressed;
  const toPress = waiting ? (opener ?? press) : null;

  // The cursor, which presses for the visitor.
  const [ghost, setGhost] = useState<{ key: string; to: HTMLElement } | null>(null);
  /** The stop whose opener the cursor pressed, so it goes on to the button. */
  const onward = useRef<string | null>(null);
  const flying = ghost?.key === key;
  function help(): void {
    if (toPress) setGhost({ key, to: toPress });
  }
  useEffect(() => {
    if (onward.current === key && press && waiting) {
      onward.current = null;
      setGhost({ key, to: press });
    }
  }, [key, press, waiting]);
  useIdle(toPress && !flying ? `${key}:${opener ? 'open' : 'press'}` : null, help);

  useEffect(() => {
    const shown = target ?? opener;
    if (!shown) return;
    shown.setAttribute('data-demo-here', '');
    const frame = requestAnimationFrame(() => bringIntoView(shown, press, cardElement()));
    return () => {
      cancelAnimationFrame(frame);
      shown.removeAttribute('data-demo-here');
    };
    // Again once the button's work shows, which can make the target taller.
  }, [target, opener, press, isDone]);

  // The footer and the page's scrolling leave this much room, so nothing stays under the card.
  useEffect(() => {
    const card = cardElement();
    if (!card || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() =>
      root.setProperty('--demo-clearance', `${card.offsetHeight}px`),
    );
    observer.observe(card);
    return () => {
      observer.disconnect();
      root.removeProperty('--demo-clearance');
    };
  }, []);

  const words = S.stop(stop);
  const route = S.routes[script.route];
  const progress = S.progress(index + 1, stops.length);
  const title = phase === 'ready' ? words.title : words.opening;
  const body =
    phase === 'ready' ? words.body : phase === 'stalled' ? (last ? S.stalledLast : S.stalled) : '';
  const helping = phase === 'ready' && waiting && (toPress !== null || flying);
  const action = helping ? S.doIt : last ? S.finish : phase === 'stalled' ? S.skipStalled : S.next;
  // Pressed but still at work: going on is allowed, not urged.
  const urged = helping || stop.act !== 'press' || isDone || phase === 'stalled';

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

  function finish(): void {
    focusHeading();
    closeDemo();
  }

  function onKeyDown(e: ReactKeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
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
        initialFocus={nextRef}
        // What is on top closes first: the pitch's goal card, or a dialog opened over this one,
        // which for a moment may not be listening yet.
        onEscapeKeyDown={(e) => {
          const above = '[data-scoutlens-modal], #content [role="group"][data-hero-mark]';
          if (document.querySelector(above)) e.preventDefault();
        }}
      >
        <div ref={inside} onKeyDown={onKeyDown} className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 pt-1">
              <p className="text-sm text-chalk-2">
                {route.name}: {route.title}
              </p>
              <DialogTitle className="type-display text-lg leading-tight">{title}</DialogTitle>
            </div>
            <IconButton label={S.close} onClick={finish} className="size-11 shrink-0">
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          </div>
          <DialogDescription className="text-base text-chalk">{body}</DialogDescription>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-sm text-chalk-2">
              <p className="flex items-center gap-3">
                <span aria-hidden="true" className="relative flex items-center gap-3">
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
              </p>
              <p>{S.timeLeft(stops.slice(index).reduce((sum, s) => sum + s.seconds, 0))}</p>
            </div>
            <div className="ml-auto flex gap-2">
              {index > 0 && (
                <Button ref={backRef} onClick={() => move(index - 1)} className="min-h-11">
                  {S.back}
                </Button>
              )}
              <Button
                ref={nextRef}
                variant={urged ? 'primary' : 'secondary'}
                onClick={() => (helping ? help() : last ? finish() : move(index + 1))}
                className="min-h-11 min-w-20"
              >
                {action}
              </Button>
            </div>
          </div>
          <p role="status" className="sr-only">
            {said}
          </p>
        </div>
      </Dialog>
      <DemoSpotlight
        target={target ?? opener}
        press={toPress}
        label={opener ? S.open : (words.press ?? '')}
      />
      {ghost && flying && (
        <GhostCursor
          from={nextRef.current}
          to={ghost.to}
          onEnd={(clicked) => {
            if (clicked && ghost.to === opener) onward.current = key;
            setGhost(null);
          }}
        />
      )}
    </>
  );
}
