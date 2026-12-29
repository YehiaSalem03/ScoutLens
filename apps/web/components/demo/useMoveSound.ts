'use client';

/**
 * Sound that follows the picture: a move's story marks its own beats on its element, and this
 * listens. A crowd under the move, a kick for each pass and shot, the roar as the ball goes in.
 */
import { useEffect } from 'react';
import { playRunUp, playSound, roar } from '@/lib/demo/sound';

/** How long the run-up takes to fade under the roar. */
const HANDOVER = 1.5;

export function useMoveSound(story: HTMLElement | null): void {
  useEffect(() => {
    if (!story) return;
    let stop: ((fade?: number) => void) | null = null;
    const hush = (fade?: number) => {
      stop?.(fade);
      stop = null;
    };
    const observer = new MutationObserver((records) => {
      for (const { attributeName: beat } of records) {
        const value = story.getAttribute(beat!);
        if (beat === 'data-demo-playing') {
          // Paused, or played to the end: the crowd goes with the picture.
          if (value === null) hush();
          else if (!stop) stop = playRunUp(Number(value));
        } else if (value === null) continue;
        else if (beat === 'data-demo-kick') playSound('kick');
        else {
          hush(HANDOVER);
          roar();
        }
      }
    });
    observer.observe(story, {
      attributeFilter: ['data-demo-playing', 'data-demo-kick', 'data-demo-goal'],
    });
    return () => {
      observer.disconnect();
      hush();
    };
  }, [story]);
}
