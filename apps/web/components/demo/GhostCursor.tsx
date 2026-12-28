'use client';

/**
 * The cursor that presses a button for the visitor: it flies from the card to the button and calls
 * the real element's click. Anything the visitor does meanwhile calls it off.
 */
import { MousePointer2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from './page-elements';

export const FLIGHT_MS = 900;
const INTERRUPTS = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const;

function centre(el: Element): string {
  const rect = el.getBoundingClientRect();
  return `translate(${rect.left + rect.width / 2}px, ${rect.top + rect.height / 2}px)`;
}

export function GhostCursor({
  from,
  to,
  onEnd,
}: {
  from: Element | null;
  to: HTMLElement;
  onEnd: (pressed: boolean) => void;
}) {
  const cursor = useRef<HTMLDivElement>(null);
  const end = useRef(onEnd);
  end.current = onEnd;

  useEffect(() => {
    const el = cursor.current!;
    const still = prefersReducedMotion();
    el.style.transform = centre(still || !from ? to : from);
    let frame = 0;
    if (!still) {
      // Two frames: the start has to be drawn before there is anything to move from.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          el.style.transition = `transform ${FLIGHT_MS - 200}ms var(--ease-out)`;
          el.style.transform = centre(to);
        });
      });
    }
    const off = () => INTERRUPTS.forEach((type) => window.removeEventListener(type, stop, true));
    const stop = () => {
      off();
      clearTimeout(timer);
      end.current(false);
    };
    const timer = setTimeout(
      () => {
        off();
        // Tabs switch on mouse down, which `click()` alone does not send.
        to.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        to.click();
        end.current(true);
      },
      still ? FLIGHT_MS / 2 : FLIGHT_MS,
    );
    INTERRUPTS.forEach((type) => window.addEventListener(type, stop, true));
    return () => {
      off();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [from, to]);

  return (
    <div ref={cursor} aria-hidden="true" data-testid="demo-cursor" className="demo-cursor">
      <MousePointer2 className="size-7 fill-chalk text-board" />
    </div>
  );
}
