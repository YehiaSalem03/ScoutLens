/**
 * Hash-keyed narration cache with no TTL.
 *
 * Design position: a narration is a pure function of (feature, prompt version, the facts shown,
 * the data version), so the key carries all of them and an entry can never be stale; only the LRU
 * bound evicts. A TTL would re-spend free-tier calls to regenerate identical text. Only outcomes
 * that are properties of the input are stored (a model answer, or a rejection by the gates): a
 * provider outage or an exhausted budget is a property of the moment and must not stick.
 */
import { createHash } from 'node:crypto';
import { TUNABLES } from '@scoutlens/shared';
import type { NarrationOutcome } from './narrate';
import type { Feature } from './prompt';

export function narrationKey(parts: {
  feature: Feature;
  promptVersion: string;
  dataVersion: string;
  /** The facts payload the model is shown (and the question for ask-why). */
  payload: unknown;
}): string {
  return createHash('sha256')
    .update(JSON.stringify([parts.feature, parts.promptVersion, parts.dataVersion, parts.payload]))
    .digest('hex');
}

/** True when the outcome says something about the input rather than about provider health. */
export function isCacheable(outcome: NarrationOutcome): boolean {
  return (
    outcome.fallback_cause === null ||
    outcome.fallback_cause === 'validation' ||
    outcome.fallback_cause === 'grounding'
  );
}

export class NarrativeCache {
  private readonly entries = new Map<string, NarrationOutcome>();

  constructor(private readonly maxEntries: number = TUNABLES.ai.narrationCacheEntries.value) {}

  get(key: string): NarrationOutcome | undefined {
    const hit = this.entries.get(key);
    if (hit === undefined) return undefined;
    // Re-insert to mark it most recently used.
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit;
  }

  set(key: string, outcome: NarrationOutcome): void {
    if (!isCacheable(outcome)) return;
    this.entries.delete(key);
    this.entries.set(key, outcome);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}
