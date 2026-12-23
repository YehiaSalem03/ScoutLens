/**
 * Whether a tour is running, and at which stop. A module store like lib/shortcuts.ts, so the button
 * on Home, the palette and the card share it without a provider. The state is mirrored to the
 * session, so a reload carries on where it was; closing or finishing forgets it.
 */
import { useSyncExternalStore } from 'react';
// Types only: stops.ts is the server's, and this module is in every page's first load.
import type { TourStop } from './stops';

export const TOUR_KEY = 'scoutlens-tour';
const IDS: readonly string[] = ['pitch', 'headline', 'player', 'compare', 'case'];

export interface TourState {
  stops: readonly TourStop[];
  index: number;
}

/** The path a stop is on: its link without the query. */
export function stopPath(stop: Pick<TourStop, 'href'>): string {
  return stop.href.split(/[?#]/)[0]!;
}

let state: TourState | null = null;
const listeners = new Set<() => void>();

function save(next: TourState | null): void {
  try {
    if (next) window.sessionStorage.setItem(TOUR_KEY, JSON.stringify(next));
    else window.sessionStorage.removeItem(TOUR_KEY);
  } catch {
    // Storage can be blocked; the tour then just does not survive a reload.
  }
}

/** Only links into this site: the value goes to the router. */
function isStop(value: unknown): value is TourStop {
  const s = value as Partial<TourStop> | null;
  return (
    typeof s === 'object' &&
    s !== null &&
    typeof s.id === 'string' &&
    IDS.includes(s.id) &&
    typeof s.href === 'string' &&
    /^\/(?![/\\])/.test(s.href) &&
    Array.isArray(s.names) &&
    s.names.every((n) => typeof n === 'string')
  );
}

function read(): TourState | null {
  try {
    const raw = window.sessionStorage.getItem(TOUR_KEY);
    if (!raw) return null;
    const { stops, index } = JSON.parse(raw) as Partial<TourState>;
    if (!Array.isArray(stops) || !stops.every(isStop)) return null;
    if (typeof index !== 'number' || !Number.isInteger(index) || !stops[index]) return null;
    return { stops, index };
  } catch {
    return null;
  }
}

function publish(next: TourState | null): void {
  state = next;
  save(next);
  listeners.forEach((l) => l());
}

export function getTour(): TourState | null {
  return state;
}

export function startTour(stops: readonly TourStop[]): void {
  if (stops.length > 0) publish({ stops, index: 0 });
}

export function goTo(index: number): void {
  if (!state || !state.stops[index] || index === state.index) return;
  publish({ stops: state.stops, index });
}

export function closeTour(): void {
  publish(null);
}

/** Carries a saved tour on after a reload, but only on the page its stop is about. */
export function resumeTour(pathname: string): void {
  if (state) return;
  const saved = read();
  if (saved && stopPath(saved.stops[saved.index]!) === pathname) publish(saved);
  else save(null);
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function useTour(): TourState | null {
  return useSyncExternalStore(subscribe, getTour, () => null);
}

let homeStarter: (() => void) | null = null;

/** Home holds the stops, so while it is mounted it is what can start a tour. */
export function registerHomeStarter(start: () => void): () => void {
  homeStarter = start;
  return () => {
    if (homeStarter === start) homeStarter = null;
  };
}

/** True when Home was there to start the tour; otherwise the caller goes to `/?tour=1`. */
export function startFromHome(): boolean {
  homeStarter?.();
  return homeStarter !== null;
}
