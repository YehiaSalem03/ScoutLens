'use client';

/**
 * The scrub cursor over the received frames. `view` is the frames up to the cursor, so dragging the
 * slider back rewinds every panel at once while the stream keeps filling the list behind it.
 * Panels are fed a deferred copy so a 20x stream cannot make the pause button wait for a
 * re-render of 3,000 frames.
 */
import { useDeferredValue, useMemo, useState } from 'react';
import type { ReplayFrame } from '@/lib/api';
import { formatClock } from './replay-model';

export function useScrubbedFrames(frames: ReplayFrame[]) {
  const [cursor, setCursor] = useState<number | null>(null);
  const view = useDeferredValue(
    useMemo(() => (cursor === null ? frames : frames.slice(0, cursor + 1)), [frames, cursor]),
  );
  const current = view.at(-1) ?? null;
  const lastIndex = Math.max(0, frames.length - 1);
  // The slider and its clock read the live frames, not the deferred panel copy: otherwise at 20x the
  // thumb sits at the live edge while the clock still shows an early minute.
  const scrubFrame = frames[cursor ?? lastIndex] ?? null;
  const clock = scrubFrame ? formatClock(scrubFrame.minute, scrubFrame.second) : '0:00';

  return { cursor, setCursor, view, current, lastIndex, clock };
}
