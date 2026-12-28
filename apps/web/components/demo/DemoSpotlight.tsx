'use client';

/**
 * Dims the page round what a stop is about, and rings the button to press with its label. Both are
 * drawn over the page and take no clicks. They follow their elements every frame, because those
 * move as the page scrolls, streams in and animates.
 */
import { useEffect, useRef } from 'react';

const PAD = 6;
/** Room a label needs above its button; with less it goes below. */
const LABEL = 96;

function cover(box: HTMLElement | null, el: HTMLElement | null, pad: number): void {
  if (!box) return;
  const rect = el?.isConnected ? el.getBoundingClientRect() : null;
  box.hidden = !rect || rect.width === 0;
  if (!rect) return;
  box.style.top = `${rect.top - pad}px`;
  box.style.left = `${rect.left - pad}px`;
  box.style.width = `${rect.width + 2 * pad}px`;
  box.style.height = `${rect.height + 2 * pad}px`;
  // Above a link in running text, or a choice in a list, the label would hide what comes before.
  box.toggleAttribute('data-below', rect.top < LABEL || !!el?.matches('p a, [aria-pressed]'));
}

export function DemoSpotlight({
  target,
  press,
  label,
  stage,
}: {
  target: HTMLElement | null;
  press: HTMLElement | null;
  label: string;
  /** The card has the screen: the page behind is dimmed all over. */
  stage: boolean;
}) {
  const dim = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const follow = () => {
      cover(dim.current, target, PAD);
      cover(ring.current, press, PAD / 2);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [target, press]);

  return (
    <div aria-hidden="true">
      {stage && <div className="demo-backdrop" />}
      {target && <div ref={dim} className="demo-dim" />}
      {press && (
        <div ref={ring} className="demo-ring">
          <span className="demo-label">{label}</span>
        </div>
      )}
    </div>
  );
}
