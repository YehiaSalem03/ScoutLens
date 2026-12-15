/**
 * Live-run helpers: choosing a subset of the questions and pacing model calls under a free-tier
 * rate limit. Pure (a clock and a sleep are passed in) so the tests need no timers or network.
 */
import type { Question } from './types';

/**
 * Keeps the questions an `--only` list names. A token matches a question id, a category or a tag
 * (`h2h`). An empty list keeps everything. A token that matches nothing is an error, so a typo
 * does not silently run a smaller suite.
 */
export function selectQuestions(all: readonly Question[], only: string | undefined): Question[] {
  const tokens = (only ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return [...all];
  const matches = (q: Question, t: string): boolean =>
    q.id === t || q.category === t || (q.tags ?? []).includes(t);
  const unknown = tokens.filter((t) => !all.some((q) => matches(q, t)));
  if (unknown.length > 0)
    throw new Error(`--only matches no question, category or tag: ${unknown.join(', ')}`);
  return all.filter((q) => tokens.some((t) => matches(q, t)));
}

export interface PacerOptions {
  /** Most calls to start in any 60 seconds. */
  rpm?: number;
  /** Most input plus output tokens in any 60 seconds. */
  tpm?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const WINDOW_MS = 60_000;

/**
 * Spaces model calls. `rpm` keeps an even gap of 60/N seconds between call starts. `tpm` waits
 * until the tokens used in the trailing 60 seconds leave room for the next call, which is
 * assumed to cost as much as the last one (input plus output).
 */
export class Pacer {
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private lastStart: number | null = null;
  private lastCost = 0;
  private readonly spent: Array<{ at: number; tokens: number }> = [];

  constructor(private readonly opts: PacerOptions) {
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  get active(): boolean {
    return Boolean(this.opts.rpm || this.opts.tpm);
  }

  /** Resolves when the next call may start. */
  async beforeCall(): Promise<void> {
    for (;;) {
      const wait = this.waitMs();
      if (wait <= 0) break;
      await this.sleep(wait);
    }
    this.lastStart = this.now();
  }

  /** Records what a finished call cost, for the token window. */
  afterCall(usage: { inputTokens: number; outputTokens: number }): void {
    this.lastCost = usage.inputTokens + usage.outputTokens;
    this.spent.push({ at: this.now(), tokens: this.lastCost });
  }

  private waitMs(): number {
    const now = this.now();
    let wait = 0;
    const { rpm, tpm } = this.opts;
    if (rpm && this.lastStart !== null) {
      wait = Math.max(wait, this.lastStart + WINDOW_MS / rpm - now);
    }
    if (tpm && this.lastCost > 0) {
      const live = this.spent.filter((s) => s.at > now - WINDOW_MS);
      let used = live.reduce((n, s) => n + s.tokens, 0);
      // Drop the oldest entries, in order, until the next call fits; wait for the last one dropped.
      for (const s of live) {
        if (used + this.lastCost <= tpm) break;
        used -= s.tokens;
        wait = Math.max(wait, s.at + WINDOW_MS - now);
      }
    }
    return Math.ceil(Math.max(0, wait));
  }
}
