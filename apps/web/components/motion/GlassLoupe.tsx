'use client';

import { useMotionValue, useMotionValueEvent, useSpring } from 'motion/react';
import { useEffect, useId, useRef } from 'react';
import { spring } from '@/lib/motion';
import { useFinePointer } from '@/lib/use-fine-pointer';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * The logo's magnifying glass as a real magnifier over a pitch. Render it as the last child of the
 * pitch `<svg>`, after a `<g id="marks">` that holds the marks to magnify. A glass with a chalk rim
 * and the marker-yellow handle follows the pointer; inside it the marks layer is drawn `zoom` times
 * larger around the pointer, so shots under the glass read bigger. Sizes are in the pitch's own
 * units (yards). It is decoration (`aria-hidden`), reads from the marks that already exist, and is
 * off on touch and with reduced motion.
 */
export function GlassLoupe({
  marksId = 'marks',
  radius = 9,
  zoom = 1.6,
}: {
  marksId?: string;
  radius?: number;
  zoom?: number;
}) {
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const active = fine && !reduced;
  const clipId = `loupe-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const root = useRef<SVGGElement>(null);
  const zoomed = useRef<SVGGElement>(null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, spring.tilt);
  const sy = useSpring(y, spring.tilt);
  const opacity = useMotionValue(0);
  const shown = useSpring(opacity, spring.soft);

  // Place the glass and re-centre the magnified copy: the point under the pointer stays put.
  const place = () => {
    const px = sx.get();
    const py = sy.get();
    root.current?.setAttribute('transform', `translate(${px} ${py})`);
    zoomed.current?.setAttribute('transform', `scale(${zoom}) translate(${-px} ${-py})`);
  };
  useMotionValueEvent(sx, 'change', place);
  useMotionValueEvent(sy, 'change', place);
  useMotionValueEvent(shown, 'change', (v) => root.current?.setAttribute('opacity', String(v)));

  useEffect(() => {
    const svg = root.current?.ownerSVGElement;
    if (!active || !svg) return;
    const onMove = (e: PointerEvent) => {
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      if (opacity.get() === 0) {
        // First entry: appear under the pointer instead of sliding in from the corner.
        sx.jump(p.x);
        sy.jump(p.y);
      }
      x.set(p.x);
      y.set(p.y);
      opacity.set(1);
    };
    const onLeave = () => opacity.set(0);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerleave', onLeave);
    return () => {
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerleave', onLeave);
    };
  }, [active, opacity, sx, sy, x, y]);

  if (!active) return null;

  const handle = radius * 0.72;
  return (
    <g ref={root} aria-hidden="true" pointerEvents="none" opacity="0">
      <clipPath id={clipId}>
        <circle r={radius} />
      </clipPath>
      <circle r={radius} fill="var(--slate-2)" />
      <g clipPath={`url(#${clipId})`}>
        <g ref={zoomed}>
          <use href={`#${marksId}`} />
        </g>
      </g>
      <path
        d={`M${handle} ${handle}L${radius * 1.55} ${radius * 1.55}`}
        stroke="#F2C94C"
        strokeWidth={radius * 0.42}
        strokeLinecap="round"
      />
      <circle r={radius} fill="none" stroke="var(--chalk)" strokeWidth={radius * 0.26} />
    </g>
  );
}
