'use client';

/** The card's two watches: for the stop's elements, and for a visitor who has stopped. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { marked, visible } from './page-elements';
import type { DemoStop } from './types';

/** How long a button waits for the visitor before the cursor presses it. */
export const IDLE_MS = 12_000;

/** What of the stop is on the page. */
export interface View {
  key: string;
  /** What the stop is about. */
  target: HTMLElement | null;
  /** What has to be pressed before the target shows. */
  opener: HTMLElement | null;
  press: HTMLElement | null;
  /** What the card must stay off. */
  keep: HTMLElement | null;
  /** Where the page shows the answer to the stop's guess. */
  answer: HTMLElement | null;
  /** The target says its button has done its work. */
  finished: boolean;
}

const NOTHING: Omit<View, 'key'> = {
  target: null,
  opener: null,
  press: null,
  keep: null,
  answer: null,
  finished: false,
};

function lookFor(stop: DemoStop, landed: boolean): Omit<View, 'key'> {
  if (landed) {
    const shown = stop.shows ? visible(marked(stop.shows)) : null;
    return { ...NOTHING, target: shown, keep: shown };
  }
  const target = visible(marked(stop.target));
  const kept = stop.keep ? visible(marked(stop.keep)) : null;
  // A button that only opens what the stop is about has done its work once that shows.
  const opens = stop.open !== undefined && stop.open === stop.press;
  return {
    target,
    opener: !target && stop.open ? visible(marked(stop.open)) : null,
    press: target && stop.press ? visible(marked(stop.press)) : null,
    keep: kept ?? target,
    answer: stop.reveals ? visible(marked(stop.reveals)) : null,
    finished: opens ? target !== null : (target?.hasAttribute('data-demo-done') ?? false),
  };
}

const same = (a: View, b: View) =>
  (Object.keys(a) as (keyof View)[]).every((field) => a[field] === b[field]);

/** Watches the page for the stop's elements. Null until it has looked. */
export function useStopView(stop: DemoStop, key: string, here: boolean, landed: boolean) {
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
export function useIdle(active: string | null, act: () => void): void {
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
