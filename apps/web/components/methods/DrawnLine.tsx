'use client';

import { useEffect, useId, useState, type RefObject, type SVGProps } from 'react';
import { ChalkPath } from '@/components/motion/ChalkPath';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Whether a chart has been scrolled to: `false` until it has, then `true` for good. `null` before
 * mount or without IntersectionObserver, when nothing should be hidden.
 */
export function useSeen(ref: RefObject<Element | null>): boolean | null {
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setSeen(!!entry?.isIntersecting);
        if (entry?.isIntersecting) observer.disconnect();
      },
      { rootMargin: '0px 0px -20% 0px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return seen;
}

/**
 * A data line that is chalked on once, when its chart is first seen. The drawing happens in a mask,
 * so a dashed series keeps its own dash pattern. The line itself is always complete in the markup.
 */
export function DrawnLine({
  points,
  seen,
  width,
  height,
  ...line
}: Omit<SVGProps<SVGPolylineElement>, 'points' | 'mask'> & {
  points: readonly (readonly [number, number])[];
  seen: boolean | null;
  /** The chart's viewBox size. */
  width: number;
  height: number;
}) {
  const reduced = useReducedMotion();
  const id = `draw-${useId().replace(/[^\w-]/g, '')}`;
  const drawing = seen !== null && !reduced;
  return (
    <>
      {drawing && (
        <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          {seen && (
            <ChalkPath
              d={`M${points.map((p) => p.join(' ')).join('L')}`}
              stroke="#fff"
              strokeWidth={8}
            />
          )}
        </mask>
      )}
      <polyline
        {...line}
        data-draw=""
        points={points.map((p) => p.join(',')).join(' ')}
        fill="none"
        mask={drawing ? `url(#${id})` : undefined}
      />
    </>
  );
}
