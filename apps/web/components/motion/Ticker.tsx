'use client';

import NumberFlow, { type Format } from '@number-flow/react';
import { useInView } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * A number that rolls up to its real value, like a stadium scoreboard.
 *
 * The final text is what the server renders and what screen readers and tests see; the roll only
 * changes what is painted once the number is on screen. `format` is the one source of that text
 * (pass the `lib/format.ts` helper the screen already uses); `options` tells the rolling digits
 * how many decimals and which sign to show, and must produce the same text as `format`.
 * With reduced motion the plain text is all there is.
 */
export function Ticker({
  value,
  format = (n) => String(n),
  options,
  prefix,
  suffix,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  options?: Format;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref, { once: true, amount: 0.6 });
  // 'text' is the server and reduced-motion state; 'zero' parks the digits at 0; 'value' rolls to the real number.
  const [phase, setPhase] = useState<'text' | 'zero' | 'value'>('text');
  const rolling = inView && !reduced;

  useEffect(() => {
    if (!rolling) return;
    setPhase('zero');
    const id = requestAnimationFrame(() => setPhase('value'));
    return () => cancelAnimationFrame(id);
  }, [rolling]);

  if (!rolling || phase === 'text') {
    return (
      <span ref={ref} className={className}>
        {prefix}
        {format(value)}
        {suffix}
      </span>
    );
  }
  return (
    <span ref={ref} className={className}>
      <NumberFlow
        value={phase === 'zero' ? 0 : value}
        format={options}
        prefix={prefix}
        suffix={suffix}
        locales="en-US"
        transformTiming={{ duration: 1400, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' }}
        spinTiming={{ duration: 1400, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' }}
        opacityTiming={{ duration: 400, easing: 'ease-out' }}
      />
    </span>
  );
}
