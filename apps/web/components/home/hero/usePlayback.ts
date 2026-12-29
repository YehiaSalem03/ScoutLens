'use client';

/** The timing of the hero's playback: when it starts and how many marks have landed. */
import { useEffect, useState } from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { seasonLanded, seasonSpeed, useTake } from './playback-store';

/** Seconds into the playback: passes begin, then shots. The lines draw from zero. */
const PASS_AT = 0.6;
const SHOT_AT = 1.5;
/** Most seconds between two marks; a short list is not stretched past this. */
const STEP_CAP = 0.25;
const SHOT_WINDOW = 10;
const PASS_WINDOW = 8;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** True once the opening splash is over and the browser is idle; at once with reduced motion. */
export function useAfterSplash(reduced: boolean): boolean {
  const [started, setStarted] = useState(reduced);
  useEffect(() => {
    if (reduced) {
      setStarted(true);
      return;
    }
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onSplashDone(() => {
      if ('requestIdleCallback' in window) {
        idle = window.requestIdleCallback(() => setStarted(true), { timeout: 500 });
      } else {
        timer = setTimeout(() => setStarted(true), 50);
      }
    });
    return () => {
      off();
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [reduced]);
  return started;
}

/**
 * How many passes and shots have landed `seconds` into the playback. The marks mount as they
 * land (so each plays its own entrance) and the counter reads the same number, which is why it
 * can only end on the totals of the rows that are drawn.
 */
export function usePlayback(shots: number, passes: number, run: boolean, instant: boolean) {
  const [landed, setLanded] = useState(() => ({
    shots: instant ? shots : 0,
    passes: instant ? passes : 0,
  }));
  const take = useTake();
  useEffect(() => {
    if (instant) {
      setLanded({ shots, passes });
      seasonLanded();
      return;
    }
    if (!run) return;
    const shotStep = Math.min(STEP_CAP, SHOT_WINDOW / Math.max(shots, 1));
    const passStep = Math.min(STEP_CAP, PASS_WINDOW / Math.max(passes, 1));
    const speed = seasonSpeed();
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = ((now - t0) / 1000) * speed;
      const s = clamp(Math.floor((t - SHOT_AT) / shotStep) + 1, 0, shots);
      const p = clamp(Math.floor((t - PASS_AT) / passStep) + 1, 0, passes);
      setLanded((prev) => (prev.shots === s && prev.passes === p ? prev : { shots: s, passes: p }));
      if (s < shots || p < passes) raf = requestAnimationFrame(tick);
      else seasonLanded();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shots, passes, run, instant, take]);
  return landed;
}
