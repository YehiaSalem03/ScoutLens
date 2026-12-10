/**
 * Per-provider failure backoff.
 *
 * Design position: after N consecutive provider failures the circuit opens for a fixed time
 * and calls are refused locally, so a dead provider costs no latency and the chain moves to
 * the next one at once (PLAN section 10). After the window one probe is let through
 * (half-open): success closes it, failure re-opens it. Budget refusals are not failures and
 * never reach here. `now` is injected so tests need no real clock.
 */

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface BreakerOptions {
  failureThreshold: number;
  openMs: number;
  now?: () => number;
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private probing = false;
  private readonly now: () => number;

  constructor(private readonly opts: BreakerOptions) {
    this.now = opts.now ?? Date.now;
  }

  state(): CircuitState {
    if (this.openedAt === null) return 'closed';
    return this.now() - this.openedAt >= this.opts.openMs ? 'half_open' : 'open';
  }

  /** Epoch ms at which an open circuit allows a probe, or null when not open. */
  reopensAt(): number | null {
    return this.openedAt === null ? null : this.openedAt + this.opts.openMs;
  }

  /** True when a call may be sent. In half-open exactly one caller gets the probe. */
  tryAcquire(): boolean {
    const s = this.state();
    if (s === 'closed') return true;
    if (s === 'open') return false;
    if (this.probing) return false;
    this.probing = true;
    return true;
  }

  onSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
    this.probing = false;
  }

  /** The call failed for a reason that says nothing about the provider's health (a rate limit): free the probe, count nothing. */
  release(): void {
    this.probing = false;
  }

  onFailure(): void {
    this.probing = false;
    this.failures += 1;
    if (this.openedAt !== null || this.failures >= this.opts.failureThreshold) {
      this.openedAt = this.now();
    }
  }
}
