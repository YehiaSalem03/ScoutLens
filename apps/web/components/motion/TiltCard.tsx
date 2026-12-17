'use client';

import { m, useMotionValue, useSpring, useTransform } from 'motion/react';
import type { PointerEvent, ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { spring } from '@/lib/motion';
import { useFinePointer } from '@/lib/use-fine-pointer';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const MAX_TILT = 5; // degrees, inside the 3-6 the design allows

/**
 * Tilts a few degrees towards the pointer on a spring, with a soft sheen that follows it. For
 * player cards, spotlight magnets and compare cards. Only on a device with a precise hover
 * pointer and when motion is allowed; on touch and with reduced motion it is a plain box.
 */
export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rotateY = useSpring(useTransform(px, [0, 1], [-MAX_TILT, MAX_TILT]), spring.tilt);
  const rotateX = useSpring(useTransform(py, [0, 1], [MAX_TILT, -MAX_TILT]), spring.tilt);
  const sheenX = useTransform(px, [0, 1], ['-30%', '30%']);
  const sheenY = useTransform(py, [0, 1], ['-30%', '30%']);
  const sheenOpacity = useSpring(0, spring.soft);

  if (reduced || !fine) return <div className={className}>{children}</div>;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width);
    py.set((e.clientY - r.top) / r.height);
    sheenOpacity.set(1);
  };
  const leave = () => {
    px.set(0.5);
    py.set(0.5);
    sheenOpacity.set(0);
  };

  return (
    <m.div
      className={cn('relative overflow-hidden', className)}
      style={{ rotateX, rotateY, transformPerspective: 800 }}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
      <m.span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1/2"
        style={{
          x: sheenX,
          y: sheenY,
          opacity: sheenOpacity,
          background:
            'radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.10), transparent 45%)',
        }}
      />
    </m.div>
  );
}
