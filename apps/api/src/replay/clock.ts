/**
 * The replay clock: turns a list of timestamped items into an Observable that emits each item
 * `gap / speed` after the previous one.
 *
 * Design position: the clock is per connection and stateless (PLAN.md D5). Nothing here is shared
 * between subscribers, and unsubscribing is the only way a timer is ever left to the process, so
 * the teardown clears it. Pause, scrub and speed changes are done by the client closing and
 * reopening the stream, so this file never needs a "paused" state to get wrong.
 */
import { Observable } from 'rxjs';

/** The timer functions the clock uses, so tests can count live timers and a fake clock can drive it. */
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const REAL_SCHEDULER: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => {
    clearTimeout(handle as NodeJS.Timeout);
  },
};

/** Wraps a scheduler and counts timers that are armed and neither fired nor cleared. */
export class CountingScheduler implements Scheduler {
  private live = 0;
  constructor(private readonly inner: Scheduler = REAL_SCHEDULER) {}

  get active(): number {
    return this.live;
  }

  setTimeout(fn: () => void, ms: number): unknown {
    this.live++;
    let settled = false;
    const handle = this.inner.setTimeout(() => {
      settled = true;
      this.live--;
      fn();
    }, ms);
    // A cleared timer never fires, so the decrement has to happen at clear time.
    return {
      handle,
      clear: () => {
        if (settled) return;
        settled = true;
        this.live--;
      },
    };
  }

  clearTimeout(token: unknown): void {
    const t = token as { handle: unknown; clear: () => void };
    t.clear();
    this.inner.clearTimeout(t.handle);
  }
}

export interface ClockItem<T> {
  /** Match time in ms (any monotone clock; only differences are used). */
  t_ms: number;
  value: T;
}

export interface ClockOptions {
  speed: number;
  /** Longest match-time gap honoured, before dividing by the speed. */
  maxGapMs: number;
  scheduler?: Scheduler;
}

/** Emits the first item on the next tick and each later item after its (capped, scaled) gap. */
export function replayClock<T>(items: readonly ClockItem<T>[], opts: ClockOptions): Observable<T> {
  const scheduler = opts.scheduler ?? REAL_SCHEDULER;
  return new Observable<T>((subscriber) => {
    let i = 0;
    let pending: unknown;

    const arm = (delayMs: number): void => {
      pending = scheduler.setTimeout(emit, delayMs);
    };
    const emit = (): void => {
      pending = undefined;
      const item = items[i];
      if (!item) {
        subscriber.complete();
        return;
      }
      i++;
      subscriber.next(item.value);
      // A consumer may unsubscribe from inside `next` (takeUntil on a close event); arming then
      // would leave a timer behind that nothing will ever clear.
      if (subscriber.closed) return;
      const upcoming = items[i];
      if (!upcoming) {
        subscriber.complete();
        return;
      }
      const gap = Math.min(Math.max(0, upcoming.t_ms - item.t_ms), opts.maxGapMs);
      arm(gap / opts.speed);
    };

    arm(0);
    return () => {
      if (pending !== undefined) scheduler.clearTimeout(pending);
      pending = undefined;
    };
  });
}
