/**
 * The pause before a saved answer is given, with the steps that found it shown again.
 *
 * Design position: a saved answer is read at once, which feels abrupt beside one that is being
 * written. It is paced like a live one instead: the lookups it really rests on appear one by one,
 * then "writing", then the answer. The figures and words are untouched, and the response still says
 * `saved`. A client that leaves ends the wait.
 */
import { CHAT_LIMITS } from '../limits';
import type { ToolTrace } from './agent-state';

/** The share of the wait spent on the lookups; the rest is "writing". */
const LOOKUP_SHARE = 0.55;
/** How often a wait looks whether the client is still there. */
const TICK_MS = 100;

export interface Pace {
  onStep?: ((step: ToolTrace) => void) | undefined;
  onWriting?: (() => void) | undefined;
  aborted?: (() => boolean) | undefined;
}

/** A wait between the two bounds, different each time. */
export function savedPauseMs(random: () => number = Math.random): number {
  const { savedPauseMinMs: min, savedPauseMaxMs: max } = CHAT_LIMITS;
  return Math.round(min.value + random() * (max.value - min.value));
}

async function wait(ms: number, aborted: () => boolean): Promise<void> {
  const end = Date.now() + ms;
  for (let left = ms; left > 0 && !aborted(); left = end - Date.now())
    await new Promise((r) => setTimeout(r, Math.min(left, TICK_MS)));
}

/** Resolves after `totalMs`, or as soon as the client is gone. */
export async function replaySteps(
  steps: readonly ToolTrace[],
  totalMs: number,
  { onStep, onWriting, aborted = () => false }: Pace = {},
): Promise<void> {
  const lookups = totalMs * LOOKUP_SHARE;
  for (const step of steps) {
    await wait(lookups / steps.length, aborted);
    if (aborted()) return;
    onStep?.(step);
  }
  if (steps.length === 0) await wait(lookups, aborted);
  if (aborted()) return;
  onWriting?.();
  await wait(totalMs - lookups, aborted);
}
