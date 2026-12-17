'use client';

import { m, type Variants } from 'motion/react';
import { Children, type ReactNode } from 'react';
import { dur, ease, STAGGER, STAGGER_CAP } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const container: Variants = { hidden: {}, show: {} };

/**
 * Staggers its direct children in by 35ms each once the group scrolls into view. Only the first
 * 12 are staggered; any past that appear at once, so a long list never feels slow. `as` picks the
 * list element so a `ul` keeps its `li` children valid.
 */
export function Stagger({
  children,
  className,
  itemClassName,
  as = 'div',
}: {
  children: ReactNode;
  className?: string;
  itemClassName?: string;
  as?: 'div' | 'ul' | 'ol';
}) {
  const reduced = useReducedMotion();
  const Container = m[as];
  const Item = as === 'div' ? m.div : m.li;
  const item: Variants = {
    hidden: { opacity: 0, y: 12 },
    show: (i: number) => ({
      opacity: 1,
      y: 0,
      transition:
        reduced || i >= STAGGER_CAP
          ? { duration: 0 }
          : { duration: dur.base, ease: ease.out, delay: i * STAGGER },
    }),
  };
  return (
    <Container
      className={className}
      variants={container}
      initial={reduced ? 'show' : 'hidden'}
      whileInView="show"
      viewport={{ once: true, amount: 0.15 }}
    >
      {Children.toArray(children).map((child, i) => (
        <Item key={i} data-reveal="" className={itemClassName} variants={item} custom={i}>
          {child}
        </Item>
      ))}
    </Container>
  );
}
