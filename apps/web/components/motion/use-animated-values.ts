'use client';

import { cubicBezier } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const easeOut = cubicBezier(...ease.out);

/**
 * Feeds `onUpdate` an eased 0 to 1, a frame at a time. Motion's `animate` would do the same, but
 * it brings the whole animation engine into the first load of every page that draws a chart.
 */
function tween(
  duration: number,
  delay: number,
  onUpdate: (t: number) => void,
  onComplete: () => void,
): () => void {
  let start: number | null = null;
  let frame = requestAnimationFrame(function step(now) {
    start ??= now + delay * 1000;
    const progress = Math.min(1, Math.max(0, (now - start) / (duration * 1000)));
    if (progress === 1) return onComplete();
    onUpdate(easeOut(progress));
    frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}

/**
 * Numbers that grow from 0 to their real values once the element they belong to is on screen,
 * and slide from the old values to the new ones when the target changes. For a drawing whose
 * geometry is computed from data (radar vertices) and so cannot be a CSS or Motion value itself.
 *
 * Attach `ref` to the drawing. Until it first scrolls into view, on the server, in jsdom and with
 * reduced motion, `values` is the `target` array itself: the true final state, so nothing is ever
 * painted wrong or left half-grown. `delay` and `duration` are seconds.
 */
export function useAnimatedValues(
  target: readonly number[],
  opts: { delay?: number; duration?: number } = {},
): { ref: React.RefObject<Element | null>; values: number[] } {
  const { delay = 0, duration = dur.hero } = opts;
  const reduced = useReducedMotion();
  const ref = useRef<Element | null>(null);
  const [started, setStarted] = useState(false);
  // What is on screen while a tween runs; null = at rest on the target.
  const [shown, setShown] = useState<number[] | null>(null);
  // The latest values painted (or the last target reached), the start of the next morph.
  const last = useRef<number[]>([...target]);
  const key = target.join(',');

  // First time on screen: park at 0 before paint if it is already visible, else wait for it.
  useLayoutEffect(() => {
    if (reduced || started) return;
    const el = ref.current;
    if (!el) return;
    const start = () => {
      last.current = target.map(() => 0);
      setShown(last.current);
      setStarted(true);
    };
    const rect = el.getBoundingClientRect();
    const sized = rect.width > 0 || rect.height > 0;
    if (sized && rect.bottom > 0 && rect.top < window.innerHeight) {
      start();
      return;
    }
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        start();
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
    // `target` is read once, when the element first shows; later changes are the morph below.
  }, [reduced, started]);

  // Grow from 0, or morph from wherever the numbers are now, to the target.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!started || reduced) return;
    const from = target.map((_, i) => last.current[i] ?? 0);
    const isFirst = first.current;
    first.current = false;
    setShown(from);
    return tween(
      duration,
      isFirst ? delay : 0,
      (t) => {
        const next = target.map((v, i) => (from[i] ?? 0) + (v - (from[i] ?? 0)) * t);
        last.current = next;
        setShown(next);
      },
      () => {
        last.current = [...target];
        setShown(null);
      },
    );
  }, [started, reduced, key, delay, duration]);

  // Motion was switched off while a tween ran: the target is the answer at once.
  useEffect(() => {
    if (reduced) {
      last.current = [...target];
      setShown(null);
    }
  }, [reduced, key]);

  return { ref, values: reduced || shown === null ? (target as number[]) : shown };
}
