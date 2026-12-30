/**
 * Whether a demo is running, and at which stop. A module store like lib/shortcuts.ts, so Home, the
 * palette and the card share it without a provider. The state is mirrored to the session, so a
 * reload carries on where it was; closing or finishing forgets it.
 *
 * This module is in every page's first load, so it stays small: what only the card does to the
 * state is in demo-actions.ts.
 */
import { useSyncExternalStore } from 'react';
import { isRoute, stopPaths } from './routes';
import type { ChoiceKey, DemoScript, DemoStop, DuelSide } from './types';

export const DEMO_KEY = 'scoutlens-demo';

export interface DemoState {
  script: DemoScript;
  index: number;
  /** Ids of the stops whose button has done its work. */
  done: readonly string[];
  pick?: 'A' | 'B' | 'C';
  guess?: number;
  /** The man the visitor chose to mark. */
  mark?: ChoiceKey;
  /** The plan chosen; like the pick, the first stands. */
  plan?: ChoiceKey;
  /** Who the visitor said had the better game, the day the two met. */
  better?: DuelSide;
  /** Skill or luck: the fan's vote, which can be changed. */
  vote?: ChoiceKey;
  /** The striker the fan said was quickest; the first answer stands. */
  quick?: number;
  /** The match the fan said Leicester went top for good after; the first answer stands. */
  race?: number;
  /** The fan's guess at Leicester's titles in the season played 1,000 times; it stands. */
  titles?: number;
  /** How many times the thousand seasons have been played: each is a new draw. */
  draws?: number;
  /** The fan's own club. */
  club?: number;
  /** How many of the shortlist's filters are on. */
  sifted?: number;
  /** Put away while the visitor looks around: only the pill that brings it back is shown. */
  folded?: boolean;
  /** Where it was put away, until the card is back and has gone there. */
  back?: string;
  /** Whose full time is shown, when it is not the pick's or the plan's: "What if". */
  viewing?: ChoiceKey;
}

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function save(next: DemoState | null): void {
  try {
    if (next) window.sessionStorage.setItem(DEMO_KEY, JSON.stringify(next));
    else window.sessionStorage.removeItem(DEMO_KEY);
  } catch {
    // Storage can be blocked; the demo then just does not survive a reload.
  }
}

/** Only links into this site: the value goes to the router. */
const isLink = (value: unknown) => typeof value === 'string' && /^\/(?![/\\])/.test(value);

function isStop(value: unknown): boolean {
  const s = value as Partial<DemoStop> | null;
  return (
    !!s &&
    typeof s.id === 'string' &&
    typeof s.target === 'string' &&
    isLink(s.href) &&
    typeof s.seconds === 'number' &&
    typeof s.facts === 'object' &&
    s.facts !== null
  );
}

const isStops = (value: unknown) => Array.isArray(value) && value.every(isStop);

export function isScript(value: unknown): value is DemoScript {
  const s = value as Partial<DemoScript> | null;
  return (
    !!s &&
    isRoute(s.route) &&
    isStops(s.stops) &&
    s.stops!.length > 0 &&
    (s.candidates === undefined ||
      (Array.isArray(s.candidates) && s.candidates.every((c) => isStops(c?.stops)))) &&
    (s.marks === undefined || Array.isArray(s.marks)) &&
    (s.plans === undefined || Array.isArray(s.plans)) &&
    (s.strikers === undefined || Array.isArray(s.strikers)) &&
    (s.race === undefined || Array.isArray(s.race.clubs)) &&
    (s.seasons === undefined || Array.isArray(s.seasons.games))
  );
}

function read(): DemoState | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DEMO_KEY) ?? 'null') as DemoState | null;
    if (!saved || !isScript(saved.script) || !saved.script.stops[saved.index]) return null;
    if (saved.back !== undefined && !isLink(saved.back)) return null;
    return Array.isArray(saved.done) ? saved : null;
  } catch {
    return null;
  }
}

/** For demo-actions.ts too, which holds what only the card does. */
export function publish(next: DemoState | null): void {
  state = next;
  save(next);
  listeners.forEach((l) => l());
}

export function getDemo(): DemoState | null {
  return state;
}

export function startDemo(script: DemoScript): void {
  if (script.stops.length > 0) publish({ script, index: 0, done: [] });
}

export function closeDemo(): void {
  publish(null);
}

/**
 * Carries a saved demo on after a reload: on a page its stop is about, or anywhere when it was put
 * away to look around.
 */
export function resumeDemo(pathname: string): void {
  if (state) return;
  const saved = read();
  const here =
    saved?.folded || stopPaths(saved?.script.stops[saved.index] ?? { href: '' }).includes(pathname);
  if (saved && here) publish(saved);
  else save(null);
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function useDemo(): DemoState | null {
  return useSyncExternalStore(subscribe, getDemo, () => null);
}

let homeStarter: (() => void) | null = null;

/** Home draws the opening question, so while it is mounted it is what can ask it. */
export function registerHomeStarter(start: () => void): () => void {
  homeStarter = start;
  return () => {
    if (homeStarter === start) homeStarter = null;
  };
}

/** True when Home was there to ask; otherwise the caller goes to `/?ask=1`. */
export function startFromHome(): boolean {
  homeStarter?.();
  return homeStarter !== null;
}

/** Query keys that do not make Home a shared search: the demo's own, the splash's and trackers'. */
const PLAIN_KEYS = /^(ask|splash|nosplash|fbclid|trk|utm_.*)$/;

function bareHome(): boolean {
  if (typeof window === 'undefined') return false;
  const { pathname, search } = window.location;
  return (
    pathname === '/' && [...new URLSearchParams(search).keys()].every((k) => PLAIN_KEYS.test(k))
  );
}

// Read as this module loads, with the document: going back to Home inside the site is not a new
// visit.
let fresh = bareHome();

/** True once per page load, and only when that load was of the bare home page. */
export function takeFreshVisit(): boolean {
  const was = fresh;
  fresh = false;
  return was;
}
