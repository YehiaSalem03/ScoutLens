'use client';

/** The idle loop: now and then one goal pulses again. */
import { useEffect, useMemo, useState } from 'react';
import type { HeroShot } from './hero-data';

const IDLE_PULSE_MS = 4500;

/** `run` is false off screen and with reduced motion; a hidden tab stops it as well. */
export function useIdlePulse(shots: readonly HeroShot[], run: boolean) {
  const [pulse, setPulse] = useState<{ idx: number; n: number } | null>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const goalIdx = useMemo(() => shots.flatMap((s, i) => (s.card.isGoal ? [i] : [])), [shots]);
  const idling = run && visible && goalIdx.length > 0;
  useEffect(() => {
    if (!idling) return;
    const id = setInterval(() => {
      const idx = goalIdx[Math.floor(Math.random() * goalIdx.length)] ?? 0;
      setPulse((p) => ({ idx, n: (p?.n ?? 0) + 1 }));
    }, IDLE_PULSE_MS);
    return () => clearInterval(id);
  }, [idling, goalIdx]);
  return pulse;
}
