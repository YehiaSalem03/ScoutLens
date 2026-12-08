/**
 * Bounded concurrency for model calls (PLAN section 4: `p-limit(LLM_NARRATION_CONCURRENCY)`).
 *
 * Design position: a profile page asks for every card's narration at once; unbounded, that bursts
 * the free-tier tokens-per-minute window and gets the whole page rate-limited. Waiters queue in
 * order. Written inline (twelve lines) instead of adding `p-limit` for one use.
 */
export class Limiter {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly concurrency: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    // A finishing task hands its slot straight to the next waiter, so a call arriving in between cannot slip past the cap.
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}
