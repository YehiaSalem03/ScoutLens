'use client';

import { useEffect, useRef, useState } from 'react';
import { ease, spring } from '@/lib/motion';
import { GlassMark } from './GlassMark';
import { finishSplash, shouldSkipSplash } from './splash';
import type { animate } from './splash-animate';

type Animate = typeof animate;
type Controls = ReturnType<Animate>;

// The animation engine stays out of the first load. A visit that will play the splash asks for it
// as soon as this module runs, without waiting for hydration.
const loadAnimate = () => import('./splash-animate');
if (
  typeof document !== 'undefined' &&
  document.documentElement.classList.contains('splash-running')
)
  void loadAnimate().catch(() => {});

/** Where the header glass is: the first `[data-brand-target]` that is laid out (mobile has one). */
function headerGlass(): DOMRect | null {
  for (const el of document.querySelectorAll('[data-brand-target]')) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return rect;
  }
  return null;
}

/**
 * The opening splash (docs/redesign/PLAN.md section 5.0): the glass draws itself on the night
 * board, the two magnets drop in, then it hops to the header logo and the page shows. About 1.7 s,
 * once per session (`SPLASH_MODE` in splash.ts).
 *
 * The server renders the overlay (a `.splash-skip` class from the pre-paint script hides it, and a
 * CSS animation hides it after 2 s if this never runs), the parts start hidden in CSS, and this
 * component plays the sequence. Any click, key, wheel, touch or scroll jumps to the end. It is
 * `aria-hidden`, holds no focusable element and never traps focus; the page is in the DOM underneath.
 */
export function Splash() {
  const [active, setActive] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const squashRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const bg = bgRef.current;
    const mark = markRef.current;
    const squash = squashRef.current;
    if (!root || !bg || !mark || !squash) return;
    if (shouldSkipSplash()) {
      // The decision needs the browser (storage, media query), so it is made after hydration.
      setActive(false);
      return;
    }
    document.documentElement.classList.add('splash-running');

    const running: Controls[] = [];
    let over = false;
    let cancelled = false;

    /** Ends the splash. `landed`: it flew to the header, so the overlay stays one more frame. */
    const end = (landed = false) => {
      if (over) return;
      over = true;
      for (const controls of running) controls.stop();
      if (landed) {
        // The mark rests on the header glass; reveal the glass, then drop the overlay a frame later.
        finishSplash();
        requestAnimationFrame(() => setActive(false));
        return;
      }
      // Skipped: hide the overlay in this frame, then reveal the header glass, never two logos.
      root.style.visibility = 'hidden';
      finishSplash();
      setActive(false);
    };
    const skip = () => end();
    const skipEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    for (const name of skipEvents)
      window.addEventListener(name, skip, { passive: true, capture: true });

    const play = (animate: Animate) => {
      const run = (...args: Parameters<Animate>): Controls => {
        const controls = animate(...args);
        running.push(controls);
        return controls;
      };

      const part = (name: string) => root.querySelector<SVGElement>(`[data-part="${name}"]`);
      const rim = part('rim');
      const halfway = part('halfway');
      const centre = part('centre');
      const handle = part('handle');
      const red = part('red');
      const blue = part('blue');
      const sweep = part('sweep');

      // 150 to 650 ms: the rim traces round, the halfway line and centre circle chalk in, the handle slides out.
      const draw = (el: SVGElement | null, delay: number, duration: number) => {
        if (!el) return;
        // A fully drawn dash leaves a hairline seam on a circle; drop the dashes once it is complete.
        void run(el, { strokeDashoffset: [1, 0] }, { delay, duration, ease: ease.chalk }).then(
          () => {
            el.style.strokeDasharray = 'none';
          },
        );
      };
      draw(rim, 0.15, 0.5);
      draw(halfway, 0.3, 0.3);
      draw(centre, 0.4, 0.3);
      if (handle) {
        run(
          handle,
          { opacity: [0, 1], x: [-3, 0], y: [-3, 0] },
          { delay: 0.45, duration: 0.2, ease: ease.out },
        );
      }
      // 650 to 1050 ms: red drops, blue 90 ms later, they nudge together once, a light sweep crosses.
      if (red) {
        run(red, { opacity: [0, 1], y: [-16, 0] }, { ...spring.magnet, delay: 0.65 });
        run(red, { x: [0, 2, 0] }, { delay: 0.95, duration: 0.24, ease: ease.out });
      }
      if (blue) {
        run(blue, { opacity: [0, 1], y: [-16, 0] }, { ...spring.magnet, delay: 0.74 });
        run(blue, { x: [0, -2, 0] }, { delay: 0.95, duration: 0.24, ease: ease.out });
      }
      if (sweep) run(sweep, { x: [0, 40] }, { delay: 0.8, duration: 0.4, ease: ease.out });
      // 1050 to 1200 ms: the squash before the jump.
      const squashed = run(
        squash,
        { scale: 0.92, y: 6 },
        { delay: 1.05, duration: 0.15, ease: ease.out },
      );

      void squashed.then(() => {
        if (cancelled || over) return;
        // 1200 to 1650 ms: the jump, measured now so it lands right after a resize or on mobile.
        const target = headerGlass();
        const from = mark.getBoundingClientRect();
        run(squash, { scale: 1, y: 0 }, { duration: 0.12, ease: ease.out });
        run(bg, { opacity: 0 }, { delay: 0.2, duration: 0.25, ease: 'linear' });
        let jump: Controls;
        if (target) {
          const dx = target.left + target.width / 2 - (from.left + from.width / 2);
          const dy = target.top + target.height / 2 - (from.top + from.height / 2);
          run(mark, { x: dx }, { duration: 0.45, ease: ease.out });
          run(mark, { scale: target.width / from.width }, { duration: 0.45, ease: ease.out });
          // Slow off the ground, then overshoot a touch and settle: the landing bounce.
          jump = run(mark, { y: dy }, { duration: 0.45, ease: [0.2, 0.9, 0.3, 1.18] });
        } else {
          jump = run(mark, { opacity: 0 }, { duration: 0.25, ease: 'linear' });
        }
        void jump.then(() => end(true));
      });
    };
    // Without the engine there is nothing to play: go straight to the page.
    void loadAnimate().then(({ animate }) => {
      if (!cancelled && !over) play(animate);
    }, skip);

    return () => {
      cancelled = true;
      for (const name of skipEvents) window.removeEventListener(name, skip, { capture: true });
      for (const controls of running) controls.stop();
    };
  }, []);

  if (!active) return null;
  return (
    <div ref={rootRef} data-splash="" aria-hidden="true">
      <div ref={bgRef} data-splash-bg="" />
      <div data-splash-stage="">
        <div ref={markRef} data-splash-mark="">
          <div ref={squashRef} className="relative size-full">
            <GlassMark size="100%" animated={false} />
            <svg
              viewBox="0 0 32 32"
              className="pointer-events-none absolute inset-0 size-full overflow-visible"
            >
              <defs>
                <clipPath id="sl-splash-lens">
                  <circle cx="13" cy="13" r="10" />
                </clipPath>
                <linearGradient id="sl-splash-sweep" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" stopColor="#fff" stopOpacity="0" />
                  <stop offset="0.5" stopColor="#fff" stopOpacity="0.5" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g clipPath="url(#sl-splash-lens)">
                <g transform="skewX(-20)">
                  <rect
                    data-part="sweep"
                    x="-8"
                    y="2"
                    width="6"
                    height="22"
                    fill="url(#sl-splash-sweep)"
                  />
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
