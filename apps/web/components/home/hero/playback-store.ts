/**
 * What the opening question tells the live pitch: play the season fast before the question, or again
 * from the start once it is dismissed; and what the pitch tells back, that the last mark has landed.
 * Home's first load has this, so it stays small.
 */
import { useSyncExternalStore } from 'react';

let take = 0;
let speed = 1;
let landed = false;
const restarts = new Set<() => void>();
const waiting: (() => void)[] = [];

/** Starts the season again from nothing, `times` as fast as usual. */
export function playSeason(times = 1): void {
  take += 1;
  speed = times;
  landed = false;
  restarts.forEach((restart) => restart());
}

export const seasonSpeed = () => speed;

export function seasonLanded(): void {
  // A later visit to Home plays at the usual speed.
  speed = 1;
  landed = true;
  waiting.splice(0).forEach((then) => then());
}

export function onSeasonLanded(then: () => void): void {
  if (landed) then();
  else waiting.push(then);
}

function subscribe(restart: () => void): () => void {
  restarts.add(restart);
  return () => void restarts.delete(restart);
}

/** Changes each time the season is to start again. */
export function useTake(): number {
  return useSyncExternalStore(
    subscribe,
    () => take,
    () => 0,
  );
}
