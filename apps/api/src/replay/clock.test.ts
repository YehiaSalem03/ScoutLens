import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CountingScheduler, replayClock } from './clock';

const items = [0, 4_000, 10_000, 70_000].map((t_ms, i) => ({ t_ms, value: i }));
const OPTS = { speed: 1, maxGapMs: 15_000 };

describe('replayClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits the first item at once and each later one after its gap divided by the speed', async () => {
    const seen: number[] = [];
    replayClock(items, { ...OPTS, speed: 5 }).subscribe((v) => seen.push(v));

    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([0]);
    await vi.advanceTimersByTimeAsync(799); // 4000 / 5 = 800 ms
    expect(seen).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(1_200); // 6000 / 5
    expect(seen).toEqual([0, 1, 2]);
  });

  it('caps a long gap (a stoppage) at maxGapMs of match time', async () => {
    const seen: number[] = [];
    replayClock(items, OPTS).subscribe((v) => seen.push(v));
    await vi.advanceTimersByTimeAsync(4_000 + 6_000);
    expect(seen).toEqual([0, 1, 2]);
    // The real gap is 60 s; the capped one is 15 s.
    await vi.advanceTimersByTimeAsync(14_999);
    expect(seen).toEqual([0, 1, 2]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual([0, 1, 2, 3]);
  });

  it('completes after the last item and leaves no timer behind', async () => {
    let done = false;
    replayClock(items, OPTS).subscribe({ complete: () => (done = true) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears its pending timer when the subscriber unsubscribes mid-stream', async () => {
    const sub = replayClock(items, OPTS).subscribe();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);
    sub.unsubscribe();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not re-arm when the consumer unsubscribes from inside next', async () => {
    const sub = replayClock(items, OPTS).subscribe(() => sub.unsubscribe());
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('emits nothing and completes for an empty list', async () => {
    const seen: number[] = [];
    let done = false;
    replayClock<number>([], OPTS).subscribe({
      next: (v) => seen.push(v),
      complete: () => (done = true),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([]);
    expect(done).toBe(true);
  });
});

describe('CountingScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts armed timers and forgets fired and cleared ones exactly once', async () => {
    const scheduler = new CountingScheduler();
    const fired = vi.fn();
    scheduler.setTimeout(fired, 100);
    const cleared = scheduler.setTimeout(fired, 200);
    expect(scheduler.active).toBe(2);

    scheduler.clearTimeout(cleared);
    scheduler.clearTimeout(cleared); // idempotent
    expect(scheduler.active).toBe(1);

    await vi.advanceTimersByTimeAsync(100);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(scheduler.active).toBe(0);
  });
});
