'use client';

/**
 * The tour card: a non-modal dialog in the corner that says why the thing on screen matters. It
 * takes the visitor from page to page, waits for each stop's `data-tour` element, outlines it and
 * scrolls it into the room left beside the card. The page stays usable throughout.
 */
import { X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import {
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
import { tourStrings } from '@/lib/strings-tour';
import type { TourStop } from './stops';
import { closeTour, getTour, goTo, stopPath, type TourState } from './tour-store';

/** How long a stop waits for its page before saying it has not loaded. */
export const STALL_MS = 8000;
/** A change shorter than this (a page that was already there) is not read out. */
const SETTLE_MS = 100;
const TOP_BAR = 56;
const PHONE = 640;

type Phase = 'opening' | 'ready' | 'stalled';

/** The first match that is on screen: React keeps a hidden copy of a page while it streams. */
function visible(selector: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (el) => el.getClientRects().length > 0,
    ) ?? null
  );
}

function focusHeading(): void {
  const heading = visible('#content h1') ?? document.getElementById('content');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus({ preventScroll: true });
}

/** Scrolls the stop between the top bar and the card (which spans a phone's whole width). */
function bringIntoView(target: HTMLElement, id: TourStop['id'], card: Element | null): void {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
  // The case study opens on its question, so that page stays at its top.
  if (id === 'case') {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  const rect = target.getBoundingClientRect();
  const bottom =
    window.innerWidth < PHONE && card ? card.getBoundingClientRect().top : window.innerHeight;
  if (rect.top >= TOP_BAR && rect.bottom <= bottom) return;
  const spare = bottom - TOP_BAR - rect.height;
  const gap = spare > 0 ? spare / 2 : 8;
  window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - TOP_BAR - gap), behavior });
}

function words(stop: TourStop): { title: string; body: string } {
  const S = tourStrings.stops;
  const name = stop.names[0] ?? '';
  switch (stop.id) {
    case 'pitch':
      return { title: S.pitch.title, body: S.pitch.body(name) };
    case 'headline':
      return { title: S.headline.title, body: S.headline.body(name) };
    case 'player':
      return stop.fromRanking === false
        ? S.playerUnranked
        : { title: S.player.title, body: S.player.body(name) };
    case 'compare':
      return { title: S.compare.title(stop.names.length), body: S.compare.body(stop.names) };
    case 'case':
      return S.case;
  }
}

export function TourCard({ tour }: { tour: TourState }) {
  const { stops, index } = tour;
  const stop = stops[index]!;
  const last = index === stops.length - 1;
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const here = pathname === stopPath(stop);
  const key = `${index}:${stop.id}:${stop.href}`;

  const inside = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Moving. `requested` is where this card has sent the router and not yet arrived.
  const [pending, startTransition] = useTransition();
  const requested = useRef(new Set<string>());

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
    const path = stopPath(next);
    if (path === pathname && requested.current.size === 0) return;
    requested.current.add(path);
    startTransition(() => router.push(next.href));
  }

  // A path this card did not ask for is Back, Forward or a link on the page.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current !== pathname) {
      seen.current = pathname;
      const now = getTour();
      if (now && pathname !== stopPath(now.stops[now.index]!) && !requested.current.has(pathname)) {
        const to = now.stops.findIndex((s) => stopPath(s) === pathname);
        if (to >= 0) select(to);
        else closeTour();
      }
    }
    if (!pending) requested.current.clear();
    // Only a change of path, or a navigation arriving, is news.
  }, [pathname, pending]);

  const following = stops[index + 1]?.href;
  useEffect(() => {
    if (following) router.prefetch(following);
  }, [following, router]);

  // Waiting for the stop's element.
  const [found, setFound] = useState<{ key: string; el: HTMLElement } | null>(null);
  const [stalled, setStalled] = useState<string | null>(null);
  useEffect(() => {
    setStalled(null);
    const timer = setTimeout(() => setStalled(key), STALL_MS);
    return () => clearTimeout(timer);
  }, [key]);
  useLayoutEffect(() => {
    setFound(null);
    if (!here) return;
    let el: HTMLElement | null = null;
    const look = () => {
      if (el?.isConnected) return;
      el = visible(`#content [data-tour="${stop.id}"]`);
      if (el) setFound({ key, el });
    };
    const observer = new MutationObserver(look);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
    look();
    return () => observer.disconnect();
  }, [key, here, stop.id]);
  const target = here && found?.key === key ? found.el : null;
  const phase: Phase = target ? 'ready' : stalled === key ? 'stalled' : 'opening';

  useEffect(() => {
    if (!target) return;
    if (stop.id !== 'case') target.setAttribute('data-tour-here', '');
    const frame = requestAnimationFrame(() =>
      bringIntoView(target, stop.id, inside.current?.closest('[role="dialog"]') ?? null),
    );
    return () => {
      cancelAnimationFrame(frame);
      target.removeAttribute('data-tour-here');
    };
  }, [target, stop.id]);

  // The footer and the page's scrolling leave this much room, so nothing stays under the card.
  useEffect(() => {
    const card = inside.current?.closest<HTMLElement>('[role="dialog"]');
    if (!card || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() =>
      root.setProperty('--tour-clearance', `${card.offsetHeight}px`),
    );
    observer.observe(card);
    return () => {
      observer.disconnect();
      root.removeProperty('--tour-clearance');
    };
  }, []);

  const S = tourStrings;
  const progress = S.progress(index + 1, stops.length);
  const { title, body } =
    phase === 'ready'
      ? words(stop)
      : {
          title: S.opening[stop.id],
          body: phase === 'stalled' ? (last ? S.stalledLast : S.stalled) : '',
        };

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
    closeTour();
  }

  function onKeyDown(e: ReactKeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    move(index + (e.key === 'ArrowRight' ? 1 : -1));
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && finish()}
      title={title}
      ownTitle
      ownDescription
      variant="corner"
      initialFocus={nextRef}
      // What is on top closes first: the pitch's goal card, or a dialog opened over this one, which
      // for a moment may not be listening yet.
      onEscapeKeyDown={(e) => {
        const above = '[data-scoutlens-modal], #content [role="group"][data-hero-mark]';
        if (document.querySelector(above)) e.preventDefault();
      }}
    >
      <div ref={inside} onKeyDown={onKeyDown} className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <DialogTitle className="type-display min-w-0 pt-2 text-lg leading-tight">
            {title}
          </DialogTitle>
          <IconButton label={S.close} onClick={finish} className="size-11 shrink-0">
            <X aria-hidden="true" className="size-5" />
          </IconButton>
        </div>
        <DialogDescription className="text-base text-chalk">{body}</DialogDescription>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-3 text-sm text-chalk-2">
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
          <div className="ml-auto flex gap-2">
            {index > 0 && (
              <Button ref={backRef} onClick={() => move(index - 1)} className="min-h-11">
                {S.back}
              </Button>
            )}
            <Button
              ref={nextRef}
              variant="primary"
              onClick={() => (last ? finish() : move(index + 1))}
              className="min-h-11 min-w-20"
            >
              {last ? S.finish : S.next}
            </Button>
          </div>
        </div>
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
    </Dialog>
  );
}
